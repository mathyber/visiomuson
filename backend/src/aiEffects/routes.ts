import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { nanoid } from 'nanoid';
import { and, desc, eq } from 'drizzle-orm';
import { mkdirSync, existsSync, rmSync, createReadStream, renameSync } from 'fs';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import { createWriteStream } from 'fs';
import { db } from '../db/client.js';
import { globalAiEffects, savedAiEffects, globalAiProcessors, savedAiProcessors } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail, requireAiEffectsAccess } from '../auth/middleware.js';
import { createRateLimitPreHandler } from '../rateLimit.js';
import { config } from '../config.js';
import { getAiEffectsSettings, clearEffectModelDefaultIfMatches } from './settings.js';
import { consumeCredit, getCreditStatus } from './credits.js';
import { moderateEffectPrompt } from './providers/openai.js';
import { resolveProvider } from './providers/registry.js';
import {
  listAllModels,
  listEnabledModels,
  getEnabledModelById,
  createModel,
  updateModel,
  deleteModel,
  isValidProviderId,
  type ModelCatalogRow,
} from './modelCatalog.js';
import { AI_EFFECT_SYSTEM_PROMPT, AI_PROCESSOR_SYSTEM_PROMPT } from './systemPrompt.js';
import { validateGeneratedCode } from './validateGeneratedCode.js';
import { sanitizeParamSchema, sanitizeStoredParamSchema, type ParamSchemaOut } from './sanitizeParamSchema.js';
import { sanitizePalette } from './sanitizePalette.js';
import {
  countGenerationsInGroup,
  finalizeGeneration,
  reserveGeneration,
  recordVerifyOutcome,
  type GenerationKind,
  type GenerationOutcome,
  type GenerationTarget,
} from './generationLog.js';

// The 1000-char user-text budget is frontend/src/components/layersSidebar/aiEffectGenerate.ts's
// MAX_AI_PROMPT_LENGTH (used directly as most prompt textareas' `maxLength`). This backend limit
// is higher than that because Quick Create's wish field is one exception: it lets the user type
// the full 1000 themselves, then quickCreate/generateQuickAiEffect.ts's buildAugmentedPrompt()
// appends an aspect-ratio line plus one line per filled track-info field (cover image/track
// name/artist/release date/extra) on top before sending — worst case (all fields filled) that
// suffix is ~523 chars, so this must cover 1000 + that, with headroom. Keep in sync with
// MAX_AI_PROMPT_LENGTH if the user-text budget changes.
const MAX_PROMPT_LENGTH = 1600;
// Ceiling on a single generated effect/step source, shared by /refine's `previousCode` and by the
// /saved + /global persistence routes. Raised from 8000 once stronger models (GPT-6-class) started
// routinely emitting 8-20k-char effects: at 8000 their output passed /generate fine, but the
// follow-up fix pass (verify failed -> /refine with that code as `previousCode`) was rejected with
// a flat 400 before it ever reached the model, so the generate->verify->fix loop died instead of
// fixing anything, and the same effect could not be saved to the library either. Sized to fit a
// long-but-sane effect (~8k tokens) with headroom, still far below Fastify's 1MB body limit.
const MAX_PREVIOUS_CODE_LENGTH = 32000;
// Defense-in-depth only, and currently a dormant one — the frontend already downscales any
// attached image to a small JPEG before sending (promptImageAttach.ts), and Fastify's own default
// bodyLimit (1_048_576 bytes, unset/default here — see index.ts's `Fastify({...})` call) rejects
// any request body over ~1MB before it even reaches route code, which is well under this 6MB
// figure. So today, neither a normal client nor a hand-crafted request can ever make this specific
// check the one that fires — Fastify's limit is always hit first. It's kept as a forward-looking
// guard rather than removed: if the global or a per-route bodyLimit is ever raised for an unrelated
// reason, this becomes the thing actually bounding image payload size again, so whoever changes
// that limit should know this check exists and is coupled to it.
const MAX_PROMPT_IMAGE_DATA_URL_LENGTH = 6_000_000;
const PROMPT_IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpe?g|webp|gif);base64,/;
// Bounds token/cost growth over a long editing session — only the most recent fixes are likely to
// still matter, and a client sending an oversized array is trivially capped rather than rejected.
const MAX_PRIOR_INSTRUCTIONS = 8;

const MAX_SAVED_EFFECT_NAME_LENGTH = 80;
const MAX_SAVED_EFFECT_PARAM_SCHEMA_JSON_LENGTH = 6000;
// Sanity/abuse guard, not a UX-facing limit — a real personal library is nowhere near this size.
const MAX_SAVED_EFFECTS_PER_USER = 60;

// Mirrors aiEffectGenerate.ts's MAX_VERIFY_ATTEMPTS on the frontend — a single "Generate"/"Fix"
// click can silently retry up to that many backend calls (same groupId) when the model's output
// fails validation or the client's sandbox verify step, without the user asking again. Only the
// first call for a groupId is billed; calls beyond this cap are billed again instead of forever
// staying free, closing the loophole of a client reusing one groupId to dodge charges indefinitely.
const MAX_FREE_RETRIES_PER_GROUP = 3;

// Saved/global AI *processor* ('aiCustom' chain step) caps — same values as the effect caps
// above, kept as separate named constants since the two libraries are independent features that
// happen to share the same limits today, not because they're coupled.
const MAX_SAVED_PROCESSOR_NAME_LENGTH = 80;
const MAX_SAVED_PROCESSOR_PARAM_SCHEMA_JSON_LENGTH = 6000;
const MAX_SAVED_PROCESSORS_PER_USER = 60;
const MAX_SAVED_PROCESSOR_FONT_LENGTH = 60;

const MAX_GLOBAL_EFFECT_ICON_LENGTH = 8;
// Thumbnails are a single 854x480 JPEG captured client-side (captureAiEffectThumbnail.ts) at
// quality 0.85 — well under 1MB in practice; the cap is an abuse guard, not a real ceiling.
const MAX_THUMBNAIL_FILE_SIZE_BYTES = 1 * 1024 * 1024;
// Backend never imports frontend `shared/` code (see CLAUDE.md) — kept in sync by hand with
// frontend/src/visualizer/shared/effects/definitions.ts's EffectCategory union, same as
// sanitizeParamSchema.ts already does for ParamDef.
const EFFECT_CATEGORIES = new Set(['radial', 'field', 'signal', 'particles', 'weather', 'light', 'beat', 'perspective', 'overlay']);

/** 'effect' (default, backward compatible with clients that don't send `target`) generates a
 * scene-drawing AI effect (`draw()`); 'processor' generates an AI post-processing chain step
 * (`process()`, transforms `params.input` — see LAYER_PROCESSOR_TYPES's 'aiCustom'). Everything
 * downstream of this (moderation, provider call, validation, sanitization, credit charging) is
 * identical for both — only the system prompt and the required entry-point function name differ. */
function resolveGenerationTarget(raw: unknown): { target: GenerationTarget; systemPrompt: string; fnName: 'draw' | 'process' } {
  if (raw === 'processor') return { target: 'processor', systemPrompt: AI_PROCESSOR_SYSTEM_PROMPT, fnName: 'process' };
  return { target: 'effect', systemPrompt: AI_EFFECT_SYSTEM_PROMPT, fnName: 'draw' };
}

type ModelResolution =
  | { ok: true; row: ModelCatalogRow }
  | { ok: false; status: number; error: string };

/** Turns a client-supplied `modelId` (or, when omitted, the admin's stored default) into an
 * actual catalog row — the ONLY place that happens, and it only ever accepts rows with
 * `enabledForUsers = true` (getEnabledModelById), regardless of who's asking. A modelId that
 * exists but isn't enabled, or doesn't exist at all, is rejected the same way a made-up one is —
 * there is no way for a request to reach a provider/model the admin hasn't explicitly enabled.
 * See db/schema.ts's aiModelCatalog doc comment for the full rationale. */
function resolveEffectModelForRequest(requestedModelId: unknown, defaultModelId: string | null): ModelResolution {
  if (requestedModelId !== undefined && requestedModelId !== null) {
    if (typeof requestedModelId !== 'string') {
      return { ok: false, status: 400, error: 'modelId must be a string' };
    }
    const row = getEnabledModelById(requestedModelId);
    if (!row) return { ok: false, status: 400, error: 'modelId is not available' };
    return { ok: true, row };
  }
  const defaultRow = defaultModelId ? getEnabledModelById(defaultModelId) : null;
  if (!defaultRow) return { ok: false, status: 503, error: 'AI effect generation is not configured' };
  return { ok: true, row: defaultRow };
}

/** Which of settings' four provider keys a resolved catalog row's provider actually needs. */
function apiKeyForProvider(provider: ModelCatalogRow['provider'], settings: ReturnType<typeof getAiEffectsSettings>): string | null {
  if (provider === 'anthropic') return settings.anthropicApiKey;
  if (provider === 'deepseek') return settings.deepseekApiKey;
  if (provider === 'grok') return settings.grokApiKey;
  return settings.openaiApiKey;
}

function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  return fenced ? fenced[1].trim() : trimmed;
}

/** Validates an optional attached reference image, given as a `data:image/...;base64,...` URL.
 * Returns undefined (no error) when `raw` is absent, since the image is optional on both routes. */
function validatePromptImage(raw: unknown): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (typeof raw !== 'string' || !PROMPT_IMAGE_DATA_URL_PATTERN.test(raw)) {
    return { ok: false, error: 'imageDataUrl must be a data:image/... URL' };
  }
  if (raw.length > MAX_PROMPT_IMAGE_DATA_URL_LENGTH) {
    return { ok: false, error: 'imageDataUrl is too large' };
  }
  return { ok: true, value: raw };
}

function sanitizePriorInstructions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, MAX_PROMPT_LENGTH))
    .slice(-MAX_PRIOR_INSTRUCTIONS);
}

type GenerationResult =
  | { ok: true; id: string; code: string; paramSchema: ParamSchemaOut; palette: string | string[] | undefined }
  | { ok: false; status: number; error: string; reason: Exclude<GenerationOutcome, 'ok' | 'pending'> };

interface ReservationBase {
  kind: GenerationKind;
  target: GenerationTarget;
  attemptNumber: number;
  prompt: string;
  instruction: string | null;
  hadImage: boolean;
  modelProvider: string;
  model: string;
}

/** Shared moderate → call provider → strip fences → validate → sanitize-params pipeline for both
 * /generate and /refine. `reservationId` is a row already inserted by chargeForAttempt() (via
 * generationLog.ts's reserveGeneration()) before this ran — every exit path here fills in that
 * same row via finalizeGeneration() rather than inserting a new one, so the admin generations log
 * still sees rejections/failures too, not just what eventually worked. */
async function moderateGenerateValidate(
  reservationId: string,
  userId: string,
  moderationText: string,
  imageDataUrl: string | undefined,
  fnName: 'draw' | 'process',
  generate: () => Promise<{ code: string; rawParams: unknown; rawPalette: unknown }>,
  log: FastifyBaseLogger,
): Promise<GenerationResult> {
  const moderation = await moderateEffectPrompt(moderationText, imageDataUrl);
  if (moderation.flagged) {
    log.warn({ userId }, '[ai-effects] Prompt flagged by moderation');
    finalizeGeneration(reservationId, { outcome: 'moderation_rejected', code: null, paramSchema: null });
    return { ok: false, status: 422, error: 'Prompt was rejected by content moderation', reason: 'moderation_rejected' };
  }

  let generated: { code: string; rawParams: unknown; rawPalette: unknown };
  try {
    generated = await generate();
  } catch (err) {
    log.error({ err, userId }, '[ai-effects] Generation request failed');
    finalizeGeneration(reservationId, { outcome: 'generation_failed', code: null, paramSchema: null });
    return { ok: false, status: 502, error: 'Failed to generate effect. Try again later.', reason: 'generation_failed' };
  }

  const code = stripMarkdownFences(generated.code);
  const validation = validateGeneratedCode(code, fnName);
  if (!validation.ok) {
    log.warn({ userId, reason: validation.reason }, '[ai-effects] Generated code rejected');
    finalizeGeneration(reservationId, { outcome: 'validation_rejected', code, paramSchema: null });
    return { ok: false, status: 422, error: 'Generated effect failed validation. Try rephrasing your prompt.', reason: 'validation_rejected' };
  }

  const paramSchema = sanitizeParamSchema(generated.rawParams);
  const palette = sanitizePalette(generated.rawPalette);
  log.info({ userId, paramCount: Object.keys(paramSchema).length }, '[ai-effects] Generated effect accepted');
  finalizeGeneration(reservationId, { outcome: 'ok', code, paramSchema });
  return { ok: true, id: reservationId, code, paramSchema, palette };
}

/** Decides whether this /generate or /refine call should spend a credit, spends one if so, and
 * reserves the generations-log row for it — all inside one synchronous better-sqlite3 transaction,
 * so a burst of concurrent requests reusing the same client-supplied groupId can no longer all read
 * the same pre-burst attempt count before any of them commits. That race was confirmed by security
 * audit: 8 concurrent /generate calls under one groupId used to cost 1 credit total instead of the
 * intended ~6, because the only row recording each attempt was written *after* the (awaited)
 * OpenAI call finished, leaving a multi-second window where countGenerationsInGroup() still saw
 * only the seed attempt. better-sqlite3 has a single synchronous connection and there is no
 * `await` anywhere in this function, so wrapping it in db.transaction() makes the read-decide-write
 * sequence atomic with respect to every other concurrent request, not just a documentation promise.
 * Charges only the first call seen for a given (userId, groupId) — later calls under the same
 * groupId are automatic retries from the SAME user action (aiEffectGenerate.ts's verify/fix loop),
 * not a fresh request, so they shouldn't bill the user again for something they only asked for
 * once. Admins are unmetered, same as consumeCredit()'s other callers. */
function chargeForAttempt(
  userId: string,
  userRole: string | null,
  groupId: string,
  reservation: ReservationBase,
  creditCost: number,
): { ok: true; creditsRemaining: number | null; reservationId: string } | { ok: false; dailyGrant: number } {
  return db.transaction(() => {
    let creditsRemaining: number | null;

    if (userRole === 'admin') {
      creditsRemaining = null;
    } else {
      const priorAttempts = countGenerationsInGroup(userId, groupId);
      if (priorAttempts > 0 && priorAttempts < MAX_FREE_RETRIES_PER_GROUP) {
        creditsRemaining = getCreditStatus(userId).balance;
      } else {
        const credit = consumeCredit(userId, creditCost);
        if (!credit.ok) return { ok: false, dailyGrant: credit.status.dailyGrant };
        creditsRemaining = credit.status.balance;
      }
    }

    const reservationId = reserveGeneration({ userId, groupId, ...reservation });
    return { ok: true, creditsRemaining, reservationId };
  });
}

interface GenerateBody {
  prompt?: string;
  groupId?: string;
  attemptNumber?: number;
  /** Optional reference image, as a `data:image/...;base64,...` URL — see providers/types.ts. */
  imageDataUrl?: string;
  /** 'effect' (default) or 'processor' — see resolveGenerationTarget(). */
  target?: string;
  /** Which aiModelCatalog row to generate with — undefined = use the admin's stored default. See
   * resolveEffectModelForRequest(): only ever resolves to an enabled row, regardless of value. */
  modelId?: string;
}

interface RefineBody {
  originalPrompt?: string;
  previousCode?: string;
  instruction?: string;
  groupId?: string;
  attemptNumber?: number;
  /** Earlier fix requests already reflected in `previousCode`, oldest first — see
   * providers/types.ts's refineEffectCode doc comment for why this is sent at all. */
  priorInstructions?: string[];
  /** Optional reference image for this fix request — see providers/types.ts. */
  imageDataUrl?: string;
  /** 'effect' (default) or 'processor' — see resolveGenerationTarget(). */
  target?: string;
  /** Same semantics as GenerateBody.modelId — see resolveEffectModelForRequest(). */
  modelId?: string;
}

interface VerifyOutcomeBody {
  id?: string;
  status?: 'accepted' | 'rejected';
  reason?: string;
  kind?: 'compile' | 'runtime';
}

interface SaveEffectBody {
  name?: string;
  prompt?: string;
  code?: string;
  /** Already-sanitized ParamSchema (frontend/src/visualizer/shared/effects/definitions.ts) with
   * `default` baked to whatever the layer's tuned values were at save time — see
   * AiEffectPromptSection.tsx. Not re-run through sanitizeParamSchema.ts: that function validates
   * the LLM's raw generation-time array shape, a different format from this already-keyed object,
   * and this data is never executed (just redisplayed to its own owner as UI descriptors) — a
   * plain-object + size check is enough. */
  paramSchema?: unknown;
  /** The generation-time palette suggestion (AiEffectPromptSection.tsx carries it forward from
   * /generate or /refine's response) — re-validated here via sanitizePalette.ts, same defensive
   * posture as everything else in this body. */
  palette?: unknown;
}

interface SaveGlobalEffectBody {
  name?: string;
  category?: string;
  icon?: string;
  code?: string;
  paramSchema?: unknown;
  palette?: unknown;
}

function normalizeSavedEffectName(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return (trimmed || 'Untitled').slice(0, MAX_SAVED_EFFECT_NAME_LENGTH);
}

interface RenameSavedBody {
  name?: string;
}

interface RenameGlobalBody {
  name?: string;
  category?: string;
  icon?: string;
}

function aiEffectThumbnailDir(scope: 'saved' | 'global', id: string): string {
  return join(config.uploadsDir, 'ai-effects', scope, id);
}

interface SaveProcessorBody {
  name?: string;
  prompt?: string;
  code?: string;
  /** See SaveEffectBody.paramSchema's doc comment — same already-sanitized/keyed shape, just for
   * the 'aiCustom' processor step's own schema instead of the generator's. */
  paramSchema?: unknown;
  /** The 'aiCustom' step's own font selection (`aiProcessorFont`) — effects have no equivalent
   * field here, they carry a palette suggestion instead (see SaveEffectBody.palette). */
  font?: string;
  /** The "use this step's own palette" toggle's saved state (`ProcessorPaletteSection.tsx`) —
   * `customPalette` reuses `sanitizePalette`'s existing hex-array validation (2-8 colors), same as
   * the LLM-suggested palette on the effect side. */
  useCustomPalette?: boolean;
  customPalette?: unknown;
}

interface SaveGlobalProcessorBody {
  name?: string;
  code?: string;
  paramSchema?: unknown;
  font?: string;
  useCustomPalette?: boolean;
  customPalette?: unknown;
}

interface RenameSavedProcessorBody {
  name?: string;
}

interface RenameGlobalProcessorBody {
  name?: string;
}

function normalizeSavedProcessorName(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return (trimmed || 'Untitled').slice(0, MAX_SAVED_PROCESSOR_NAME_LENGTH);
}

/** Null when absent/blank — `aiProcessorFont` itself is optional (no font used yet), same as on `Layer`. */
function normalizeSavedProcessorFont(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed ? trimmed.slice(0, MAX_SAVED_PROCESSOR_FONT_LENGTH) : null;
}

/** Null when absent/invalid — reuses `sanitizePalette`'s hex-array validation (2-8 colors) rather
 * than duplicating it; a plain preset-name result (that function's other valid shape) is rejected
 * here since `customPalette` is always a concrete color list, never a preset reference. */
function normalizeSavedProcessorCustomPalette(raw: unknown): string | null {
  const sanitized = sanitizePalette(raw);
  return Array.isArray(sanitized) ? JSON.stringify(sanitized) : null;
}

function aiProcessorThumbnailDir(scope: 'saved' | 'global', id: string): string {
  return join(config.uploadsDir, 'ai-processors', scope, id);
}

// The credit system is the primary usage gate, but it's not a rate limit: admins are unmetered
// (chargeForAttempt() skips them entirely), and even a metered user's daily grant says nothing
// about how fast those credits can be spent — nothing previously stopped a burst of calls in a
// tight loop. Keyed per-user (this preHandler runs after `authenticate`, so request.userId is
// already set) rather than per-IP, since these routes are always authenticated anyway. Generous
// enough that a real user clicking Generate/Fix repeatedly, or the client's own up-to-3-attempt
// verify/fix retry loop (aiEffectGenerate.ts), never comes close to it.
const aiGenerationRateLimit = createRateLimitPreHandler({
  keyPrefix: 'ai-effects-generate',
  max: 30,
  windowMs: 5 * 60 * 1000,
  keyFn: (request) => (request.userId ? [`user:${request.userId}`] : [`ip:${request.ip}`]),
});

export default async function aiEffectsRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: MAX_THUMBNAIL_FILE_SIZE_BYTES } });

  app.post<{ Body: GenerateBody }>(
    '/generate',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess, aiGenerationRateLimit] },
    async (request, reply) => {
      const settings = getAiEffectsSettings();
      const modelResolution = resolveEffectModelForRequest(request.body?.modelId, settings.effectModelId);
      if (!modelResolution.ok) {
        return reply.status(modelResolution.status).send({ error: modelResolution.error });
      }
      const { row: effectModel } = modelResolution;
      const apiKey = apiKeyForProvider(effectModel.provider, settings);
      if (!apiKey) {
        return reply.status(503).send({ error: 'AI effect generation is not configured' });
      }

      const prompt = request.body?.prompt?.trim();
      if (!prompt) {
        return reply.status(400).send({ error: 'prompt is required' });
      }
      if (prompt.length > MAX_PROMPT_LENGTH) {
        return reply.status(400).send({ error: `prompt exceeds ${MAX_PROMPT_LENGTH} characters` });
      }
      const image = validatePromptImage(request.body?.imageDataUrl);
      if (!image.ok) return reply.status(400).send({ error: image.error });
      if (image.value && !effectModel.supportsImage) {
        return reply.status(400).send({ error: 'This model does not accept an attached image' });
      }

      const userId = request.userId!;
      const groupId = request.body?.groupId || nanoid();
      const attemptNumber = Number.isInteger(request.body?.attemptNumber) ? request.body!.attemptNumber! : 1;

      const { target, systemPrompt, fnName } = resolveGenerationTarget(request.body?.target);

      // Charged before the call is made — an attempt that fails moderation or generation is still
      // real cost. The credit balance is the only usage gate on this route: it already blocks a
      // user with none, and shouldn't also cap a user who has plenty (e.g. an admin-granted bonus
      // balance) below what they're entitled to. See chargeForAttempt() for why this isn't simply
      // "one credit per call" — a single click can retry silently under the same groupId.
      const charge = chargeForAttempt(userId, request.userRole, groupId, {
        kind: 'generate', target, attemptNumber, prompt, instruction: null, hadImage: Boolean(image.value),
        modelProvider: effectModel.provider, model: effectModel.model,
      }, effectModel.creditCost);
      if (!charge.ok) {
        return reply.status(402).send({
          error: 'Out of AI credits for today. Resets at 00:00 UTC.',
          errorCode: 'INSUFFICIENT_CREDITS',
          creditsRemaining: 0,
          dailyCreditGrant: charge.dailyGrant,
        });
      }
      const creditsRemaining = charge.creditsRemaining;

      const outcome = await moderateGenerateValidate(
        charge.reservationId,
        userId,
        prompt,
        image.value,
        fnName,
        () => resolveProvider(effectModel.provider).generateEffectCode(prompt, systemPrompt, image.value, {
          apiKey,
          model: effectModel.model,
          reasoningEffort: effectModel.provider === 'openai' ? settings.reasoningEffort : null,
        }),
        request.log,
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error, reason: outcome.reason, creditsRemaining });
      return reply.send({ id: outcome.id, code: outcome.code, paramSchema: outcome.paramSchema, palette: outcome.palette, creditsRemaining });
    },
  );

  app.post<{ Body: RefineBody }>(
    '/refine',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess, aiGenerationRateLimit] },
    async (request, reply) => {
      const settings = getAiEffectsSettings();
      const modelResolution = resolveEffectModelForRequest(request.body?.modelId, settings.effectModelId);
      if (!modelResolution.ok) {
        return reply.status(modelResolution.status).send({ error: modelResolution.error });
      }
      const { row: effectModel } = modelResolution;
      const apiKey = apiKeyForProvider(effectModel.provider, settings);
      if (!apiKey) {
        return reply.status(503).send({ error: 'AI effect generation is not configured' });
      }

      const originalPrompt = request.body?.originalPrompt?.trim();
      const previousCode = request.body?.previousCode;
      const instruction = request.body?.instruction?.trim();
      if (!originalPrompt || !previousCode || !instruction) {
        return reply.status(400).send({ error: 'originalPrompt, previousCode, and instruction are required' });
      }
      // originalPrompt lacked this check previously — it's client-controlled free text forwarded
      // to OpenAI as a `role: 'user'` message (providers/openai.ts), so an unbounded value let a
      // single credit push far more (unmoderated, see below) text at the model than the 500-char
      // UI ever intended. Confirmed by security audit: Fastify's default 1MB body limit was the
      // only actual ceiling before this.
      if (originalPrompt.length > MAX_PROMPT_LENGTH) {
        return reply.status(400).send({ error: `originalPrompt exceeds ${MAX_PROMPT_LENGTH} characters` });
      }
      if (instruction.length > MAX_PROMPT_LENGTH) {
        return reply.status(400).send({ error: `instruction exceeds ${MAX_PROMPT_LENGTH} characters` });
      }
      if (previousCode.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'previousCode is too large' });
      }
      const image = validatePromptImage(request.body?.imageDataUrl);
      if (!image.ok) return reply.status(400).send({ error: image.error });
      if (image.value && !effectModel.supportsImage) {
        return reply.status(400).send({ error: 'This model does not accept an attached image' });
      }

      const userId = request.userId!;
      const groupId = request.body?.groupId || nanoid();
      const attemptNumber = Number.isInteger(request.body?.attemptNumber) ? request.body!.attemptNumber! : 1;
      const priorInstructions = sanitizePriorInstructions(request.body?.priorInstructions);

      const { target, systemPrompt, fnName } = resolveGenerationTarget(request.body?.target);

      const charge = chargeForAttempt(userId, request.userRole, groupId, {
        kind: 'refine', target, attemptNumber, prompt: originalPrompt, instruction, hadImage: Boolean(image.value),
        modelProvider: effectModel.provider, model: effectModel.model,
      }, effectModel.creditCost);
      if (!charge.ok) {
        return reply.status(402).send({
          error: 'Out of AI credits for today. Resets at 00:00 UTC.',
          errorCode: 'INSUFFICIENT_CREDITS',
          creditsRemaining: 0,
          dailyCreditGrant: charge.dailyGrant,
        });
      }
      const creditsRemaining = charge.creditsRemaining;

      // Moderate every piece of user-authored free text that actually reaches OpenAI on this call
      // (providers/openai.ts sends originalPrompt and priorInstructions as prior turns, not just
      // instruction) — previously only `instruction` was checked, so a policy-violating
      // originalPrompt or prior fix instruction would reach the model, and the vendor, unmoderated.
      const moderationText = [originalPrompt, ...priorInstructions, instruction].join('\n');

      const outcome = await moderateGenerateValidate(
        charge.reservationId,
        userId,
        moderationText,
        image.value,
        fnName,
        () => resolveProvider(effectModel.provider).refineEffectCode({
          originalPrompt, previousCode, instruction, systemPrompt, priorInstructions, imageDataUrl: image.value,
          apiKey,
          model: effectModel.model,
          reasoningEffort: effectModel.provider === 'openai' ? settings.reasoningEffort : null,
        }),
        request.log,
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error, reason: outcome.reason, creditsRemaining });
      return reply.send({ id: outcome.id, code: outcome.code, paramSchema: outcome.paramSchema, palette: outcome.palette, creditsRemaining });
    },
  );

  // Reported by the client once its isolated sandbox verification (aiEffectVerify.ts) finishes —
  // that step only runs in the browser, so this is the only way the backend (and the admin log)
  // ever learns *why* a candidate needed another attempt, not just that another /generate or
  // /refine call happened.
  app.post<{ Body: VerifyOutcomeBody }>(
    '/verify-outcome',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const { id, status, reason, kind } = request.body ?? {};
      if (!id || (status !== 'accepted' && status !== 'rejected')) {
        return reply.status(400).send({ error: 'id and a valid status are required' });
      }
      const updated = recordVerifyOutcome(id, request.userId!, status, reason ?? null, kind ?? null);
      if (!updated) return reply.status(404).send({ error: 'Generation record not found' });
      return reply.send({ ok: true });
    },
  );

  // Read-only balance check, polled by the prompt UI to show "N left today" without waiting for a
  // failed generate/refine call. Admins are unmetered (see consumeCredit's callers above) — report
  // that explicitly rather than a real balance, so the UI can show "unlimited" instead of a number.
  app.get(
    '/credits',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      if (request.userRole === 'admin') {
        const { dailyCreditGrant } = getAiEffectsSettings();
        return reply.send({ balance: null, dailyGrant: dailyCreditGrant, bonusBalance: null, unlimited: true });
      }
      const status = getCreditStatus(request.userId!);
      return reply.send({ balance: status.balance, dailyGrant: status.dailyGrant, bonusBalance: status.bonusBalance, unlimited: false });
    },
  );

  // Admin-managed model catalog (db/schema.ts's aiModelCatalog) — GET /models is the user-facing
  // picker's data source (enabled rows only, minimal DTO); GET /models/admin plus the
  // create/update/delete routes below are the admin CRUD panel. See resolveEffectModelForRequest()
  // above for why the enabled/disabled split is the actual security boundary, not anything here.
  app.get('/models', { preHandler: optionalAuth }, async (_request, reply) => {
    const { effectModelId } = getAiEffectsSettings();
    const items = listEnabledModels().map((row) => ({
      id: row.id,
      provider: row.provider,
      label: row.label,
      creditCost: row.creditCost,
      supportsImage: row.supportsImage,
      isDefault: row.id === effectModelId,
    }));
    return reply.send({ items });
  });

  app.get('/models/admin', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    const { effectModelId } = getAiEffectsSettings();
    const items = listAllModels().map((row) => ({ ...row, isDefault: row.id === effectModelId }));
    return reply.send({ items });
  });

  app.post<{ Body: { provider?: string; model?: string; label?: string; creditCost?: number; enabledForUsers?: boolean; supportsImage?: boolean } }>(
    '/models',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { provider, model, label, creditCost, enabledForUsers, supportsImage } = request.body ?? {};
      if (!isValidProviderId(provider)) {
        return reply.status(400).send({ error: 'provider must be "openai" or "anthropic"' });
      }
      const trimmedModel = typeof model === 'string' ? model.trim() : '';
      if (!trimmedModel) return reply.status(400).send({ error: 'model is required' });
      const trimmedLabel = typeof label === 'string' ? label.trim() : '';
      if (!trimmedLabel) return reply.status(400).send({ error: 'label is required' });
      if (!Number.isInteger(creditCost) || creditCost! < 1) {
        return reply.status(400).send({ error: 'creditCost must be a positive integer' });
      }

      const created = createModel({
        provider,
        model: trimmedModel.slice(0, 200),
        label: trimmedLabel.slice(0, 200),
        creditCost: creditCost!,
        enabledForUsers: enabledForUsers === true,
        supportsImage: supportsImage !== false,
      });
      return reply.status(201).send(created);
    },
  );

  app.patch<{ Params: { id: string }; Body: { provider?: string; model?: string; label?: string; creditCost?: number; enabledForUsers?: boolean; supportsImage?: boolean } }>(
    '/models/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { provider, model, label, creditCost, enabledForUsers, supportsImage } = request.body ?? {};
      if (provider !== undefined && !isValidProviderId(provider)) {
        return reply.status(400).send({ error: 'provider must be "openai" or "anthropic"' });
      }
      if (model !== undefined && !model.trim()) {
        return reply.status(400).send({ error: 'model cannot be empty' });
      }
      if (label !== undefined && !label.trim()) {
        return reply.status(400).send({ error: 'label cannot be empty' });
      }
      if (creditCost !== undefined && (!Number.isInteger(creditCost) || creditCost < 1)) {
        return reply.status(400).send({ error: 'creditCost must be a positive integer' });
      }

      const updated = updateModel(request.params.id, {
        ...(provider !== undefined ? { provider } : {}),
        ...(model !== undefined ? { model: model.trim().slice(0, 200) } : {}),
        ...(label !== undefined ? { label: label.trim().slice(0, 200) } : {}),
        ...(creditCost !== undefined ? { creditCost } : {}),
        ...(enabledForUsers !== undefined ? { enabledForUsers } : {}),
        ...(supportsImage !== undefined ? { supportsImage } : {}),
      });
      if (!updated) return reply.status(404).send({ error: 'Model not found' });
      return reply.send(updated);
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/models/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const deleted = deleteModel(request.params.id);
      if (!deleted) return reply.status(404).send({ error: 'Model not found' });
      clearEffectModelDefaultIfMatches(request.params.id);
      return reply.send({ ok: true });
    },
  );

  // Personal library of AI effects the user chose to keep — see CLAUDE.md. Gated by the same
  // access flag as generation itself: no point saving/browsing effects for someone who can't
  // generate any, and it avoids a second allowlist for what's really a downstream feature.
  app.get(
    '/saved',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const rows = db
        .select()
        .from(savedAiEffects)
        .where(eq(savedAiEffects.userId, request.userId!))
        .orderBy(desc(savedAiEffects.createdAt))
        .all();

      return reply.send({ items: rows.map(toSavedEffectOut) });
    },
  );

  app.post<{ Body: SaveEffectBody }>(
    '/saved',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const prompt = request.body?.prompt?.trim();
      const code = request.body?.code;
      if (!prompt || !code) {
        return reply.status(400).send({ error: 'prompt and code are required' });
      }
      if (code.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'code is too large' });
      }
      // This route previously accepted `code` as an opaque string with only a length check —
      // validateGeneratedCode() (the same AST/denylist check every /generate and /refine
      // response goes through) was never called here, so a client could persist and later run
      // code referencing `fetch`/`document`/`eval`/etc., or lacking a `draw` entry point
      // entirely. Confirmed by security audit (a probe payload with `fetch`+`document`+no
      // `draw()` was accepted and stored verbatim). Not the sandbox boundary either way (see
      // validateGeneratedCode.ts's own doc comment) — this is defense-in-depth.
      const codeValidation = validateGeneratedCode(code, 'draw');
      if (!codeValidation.ok) {
        return reply.status(400).send({ error: `code failed validation: ${codeValidation.reason}` });
      }
      if (typeof request.body?.paramSchema !== 'object' || request.body.paramSchema === null || Array.isArray(request.body.paramSchema)) {
        return reply.status(400).send({ error: 'paramSchema must be an object' });
      }
      // Sanitized (not just size-capped) — a /global entry in particular is served to and
      // rendered by every visitor's SchemaParamsPanel/AiSandboxRunner, not just its owner. See
      // sanitizeStoredParamSchema()'s doc comment.
      const paramSchema = sanitizeStoredParamSchema(request.body.paramSchema);
      const paramSchemaJson = JSON.stringify(paramSchema);
      if (paramSchemaJson.length > MAX_SAVED_EFFECT_PARAM_SCHEMA_JSON_LENGTH) {
        return reply.status(400).send({ error: 'paramSchema is too large' });
      }

      const existingCount = db
        .select({ id: savedAiEffects.id })
        .from(savedAiEffects)
        .where(eq(savedAiEffects.userId, userId))
        .all().length;
      if (existingCount >= MAX_SAVED_EFFECTS_PER_USER) {
        return reply.status(400).send({ error: `You can save up to ${MAX_SAVED_EFFECTS_PER_USER} effects` });
      }

      const palette = sanitizePalette(request.body?.palette);

      const id = nanoid();
      const now = Date.now();
      db.insert(savedAiEffects)
        .values({
          id,
          userId,
          name: normalizeSavedEffectName(request.body?.name),
          prompt: prompt.slice(0, MAX_PROMPT_LENGTH),
          code,
          paramSchema: paramSchemaJson,
          defaultPalette: palette !== undefined ? JSON.stringify(palette) : null,
          createdAt: now,
        })
        .run();

      const created = db.select().from(savedAiEffects).where(eq(savedAiEffects.id, id)).get()!;
      return reply.status(201).send(toSavedEffectOut(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameSavedBody }>(
    '/saved/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select()
        .from(savedAiEffects)
        .where(and(eq(savedAiEffects.id, request.params.id), eq(savedAiEffects.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved effect not found' });

      const name = normalizeSavedEffectName(request.body?.name ?? existing.name);
      db.update(savedAiEffects).set({ name }).where(eq(savedAiEffects.id, existing.id)).run();

      const updated = db.select().from(savedAiEffects).where(eq(savedAiEffects.id, existing.id)).get()!;
      return reply.send(toSavedEffectOut(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/saved/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select({ id: savedAiEffects.id })
        .from(savedAiEffects)
        .where(and(eq(savedAiEffects.id, request.params.id), eq(savedAiEffects.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved effect not found' });

      db.delete(savedAiEffects).where(eq(savedAiEffects.id, existing.id)).run();
      try { rmSync(aiEffectThumbnailDir('saved', existing.id), { recursive: true, force: true }); } catch { /* best-effort cleanup */ }
      return reply.send({ ok: true });
    },
  );

  // Thumbnail upload/serve for a saved effect — captured client-side once at save time (see
  // captureAiEffectThumbnail.ts), lets the picker show a static image instead of running a live
  // renderer per card. Best-effort from the frontend's point of view: a failed upload here never
  // undoes the effect save that already happened (see AiEffectPromptSection.tsx).
  app.post<{ Params: { id: string } }>(
    '/saved/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select({ id: savedAiEffects.id })
        .from(savedAiEffects)
        .where(and(eq(savedAiEffects.id, request.params.id), eq(savedAiEffects.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved effect not found' });

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const dir = aiEffectThumbnailDir('saved', existing.id);
      mkdirSync(dir, { recursive: true });
      const thumbnailPath = join(dir, 'thumbnail.jpg');
      const tempThumbnailPath = join(dir, `thumbnail-upload-${nanoid()}.jpg`);
      try {
        await pipeline(data.file, createWriteStream(tempThumbnailPath));
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Thumbnail exceeds ${Math.floor(MAX_THUMBNAIL_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
      }
      try {
        if (existsSync(thumbnailPath)) rmSync(thumbnailPath, { force: true });
        renameSync(tempThumbnailPath, thumbnailPath);
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(500).send({ error: 'Failed to store thumbnail file' });
      }

      db.update(savedAiEffects).set({ thumbnailPath }).where(eq(savedAiEffects.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/saved/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select()
        .from(savedAiEffects)
        .where(and(eq(savedAiEffects.id, request.params.id), eq(savedAiEffects.userId, userId)))
        .get();
      if (!existing?.thumbnailPath || !existsSync(existing.thumbnailPath)) {
        return reply.status(404).send({ error: 'Thumbnail not found' });
      }
      const stream = createReadStream(existing.thumbnailPath);
      stream.on('error', () => {});
      return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=86400').send(stream);
    },
  );

  // Admin-curated AI effects visible to every user as if they were regular hand-written effects
  // (see CLAUDE.md) — analogous to layer templates: public read (optionalAuth, no ai-effects
  // allowlist gate), admin-only write.
  app.get('/global', { preHandler: optionalAuth }, async (_request, reply) => {
    const rows = db
      .select()
      .from(globalAiEffects)
      .orderBy(desc(globalAiEffects.createdAt))
      .all();
    return reply.send({ items: rows.map(toGlobalEffectOut) });
  });

  app.post<{ Body: SaveGlobalEffectBody }>(
    '/global',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.userId!;
      const code = request.body?.code;
      if (!code || code.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'code is required and must not exceed the size limit' });
      }
      // See the /saved POST handler above for why this check exists — same gap, and higher
      // stakes here: a global effect runs for every visitor, including unauthenticated ones
      // (GET /global is optionalAuth).
      const codeValidation = validateGeneratedCode(code, 'draw');
      if (!codeValidation.ok) {
        return reply.status(400).send({ error: `code failed validation: ${codeValidation.reason}` });
      }
      const category = request.body?.category;
      if (typeof category !== 'string' || !EFFECT_CATEGORIES.has(category)) {
        return reply.status(400).send({ error: 'category must be a valid effect category' });
      }
      const icon = typeof request.body?.icon === 'string' && request.body.icon.trim()
        ? request.body.icon.trim().slice(0, MAX_GLOBAL_EFFECT_ICON_LENGTH)
        : '✨';
      if (typeof request.body?.paramSchema !== 'object' || request.body.paramSchema === null || Array.isArray(request.body.paramSchema)) {
        return reply.status(400).send({ error: 'paramSchema must be an object' });
      }
      // Sanitized (not just size-capped) — a /global entry in particular is served to and
      // rendered by every visitor's SchemaParamsPanel/AiSandboxRunner, not just its owner. See
      // sanitizeStoredParamSchema()'s doc comment.
      const paramSchema = sanitizeStoredParamSchema(request.body.paramSchema);
      const paramSchemaJson = JSON.stringify(paramSchema);
      if (paramSchemaJson.length > MAX_SAVED_EFFECT_PARAM_SCHEMA_JSON_LENGTH) {
        return reply.status(400).send({ error: 'paramSchema is too large' });
      }

      const palette = sanitizePalette(request.body?.palette);

      const id = nanoid();
      const now = Date.now();
      db.insert(globalAiEffects)
        .values({
          id,
          name: normalizeSavedEffectName(request.body?.name),
          category,
          icon,
          code,
          paramSchema: paramSchemaJson,
          defaultPalette: palette !== undefined ? JSON.stringify(palette) : null,
          createdByUserId: userId,
          createdAt: now,
        })
        .run();

      const created = db.select().from(globalAiEffects).where(eq(globalAiEffects.id, id)).get()!;
      return reply.status(201).send(toGlobalEffectOut(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameGlobalBody }>(
    '/global/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(globalAiEffects)
        .where(eq(globalAiEffects.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global effect not found' });

      const name = normalizeSavedEffectName(request.body?.name ?? existing.name);
      const category = typeof request.body?.category === 'string' && EFFECT_CATEGORIES.has(request.body.category)
        ? request.body.category
        : existing.category;
      const icon = typeof request.body?.icon === 'string' && request.body.icon.trim()
        ? request.body.icon.trim().slice(0, MAX_GLOBAL_EFFECT_ICON_LENGTH)
        : existing.icon;

      db.update(globalAiEffects).set({ name, category, icon }).where(eq(globalAiEffects.id, existing.id)).run();

      const updated = db.select().from(globalAiEffects).where(eq(globalAiEffects.id, existing.id)).get()!;
      return reply.send(toGlobalEffectOut(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/global/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select({ id: globalAiEffects.id })
        .from(globalAiEffects)
        .where(eq(globalAiEffects.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global effect not found' });

      db.delete(globalAiEffects).where(eq(globalAiEffects.id, existing.id)).run();
      try { rmSync(aiEffectThumbnailDir('global', existing.id), { recursive: true, force: true }); } catch { /* best-effort cleanup */ }
      return reply.send({ ok: true });
    },
  );

  // Thumbnail upload/serve for a global effect — same rationale as the /saved variant above,
  // but admin-only to write and public to read (matches GET /global's optionalAuth).
  app.post<{ Params: { id: string } }>(
    '/global/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select({ id: globalAiEffects.id })
        .from(globalAiEffects)
        .where(eq(globalAiEffects.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global effect not found' });

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const dir = aiEffectThumbnailDir('global', existing.id);
      mkdirSync(dir, { recursive: true });
      const thumbnailPath = join(dir, 'thumbnail.jpg');
      const tempThumbnailPath = join(dir, `thumbnail-upload-${nanoid()}.jpg`);
      try {
        await pipeline(data.file, createWriteStream(tempThumbnailPath));
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Thumbnail exceeds ${Math.floor(MAX_THUMBNAIL_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
      }
      try {
        if (existsSync(thumbnailPath)) rmSync(thumbnailPath, { force: true });
        renameSync(tempThumbnailPath, thumbnailPath);
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(500).send({ error: 'Failed to store thumbnail file' });
      }

      db.update(globalAiEffects).set({ thumbnailPath }).where(eq(globalAiEffects.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>('/global/:id/thumbnail', { preHandler: optionalAuth }, async (request, reply) => {
    const existing = db
      .select()
      .from(globalAiEffects)
      .where(eq(globalAiEffects.id, request.params.id))
      .get();
    if (!existing?.thumbnailPath || !existsSync(existing.thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }
    const stream = createReadStream(existing.thumbnailPath);
    stream.on('error', () => {});
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'public, max-age=86400').send(stream);
  });

  // Personal library of AI processors ('aiCustom' chain step) — processor-step counterpart of
  // /saved above. Same access gate: no point saving/browsing processors for someone who can't
  // generate any.
  app.get(
    '/saved-processors',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const rows = db
        .select()
        .from(savedAiProcessors)
        .where(eq(savedAiProcessors.userId, request.userId!))
        .orderBy(desc(savedAiProcessors.createdAt))
        .all();

      return reply.send({ items: rows.map(toSavedProcessorOut) });
    },
  );

  app.post<{ Body: SaveProcessorBody }>(
    '/saved-processors',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const prompt = request.body?.prompt?.trim();
      const code = request.body?.code;
      if (!prompt || !code) {
        return reply.status(400).send({ error: 'prompt and code are required' });
      }
      if (code.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'code is too large' });
      }
      // See the effect /saved POST handler for why this check exists — processor fnName is
      // 'process', not 'draw'.
      const codeValidation = validateGeneratedCode(code, 'process');
      if (!codeValidation.ok) {
        return reply.status(400).send({ error: `code failed validation: ${codeValidation.reason}` });
      }
      if (typeof request.body?.paramSchema !== 'object' || request.body.paramSchema === null || Array.isArray(request.body.paramSchema)) {
        return reply.status(400).send({ error: 'paramSchema must be an object' });
      }
      // See the effect /saved POST handler above — same sanitize-not-just-size-cap rationale.
      const paramSchema = sanitizeStoredParamSchema(request.body.paramSchema);
      const paramSchemaJson = JSON.stringify(paramSchema);
      if (paramSchemaJson.length > MAX_SAVED_PROCESSOR_PARAM_SCHEMA_JSON_LENGTH) {
        return reply.status(400).send({ error: 'paramSchema is too large' });
      }

      const existingCount = db
        .select({ id: savedAiProcessors.id })
        .from(savedAiProcessors)
        .where(eq(savedAiProcessors.userId, userId))
        .all().length;
      if (existingCount >= MAX_SAVED_PROCESSORS_PER_USER) {
        return reply.status(400).send({ error: `You can save up to ${MAX_SAVED_PROCESSORS_PER_USER} processors` });
      }

      const id = nanoid();
      const now = Date.now();
      db.insert(savedAiProcessors)
        .values({
          id,
          userId,
          name: normalizeSavedProcessorName(request.body?.name),
          prompt: prompt.slice(0, MAX_PROMPT_LENGTH),
          code,
          paramSchema: paramSchemaJson,
          font: normalizeSavedProcessorFont(request.body?.font),
          customPalette: normalizeSavedProcessorCustomPalette(request.body?.customPalette),
          useCustomPalette: request.body?.useCustomPalette === true,
          createdAt: now,
        })
        .run();

      const created = db.select().from(savedAiProcessors).where(eq(savedAiProcessors.id, id)).get()!;
      return reply.status(201).send(toSavedProcessorOut(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameSavedProcessorBody }>(
    '/saved-processors/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select()
        .from(savedAiProcessors)
        .where(and(eq(savedAiProcessors.id, request.params.id), eq(savedAiProcessors.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved processor not found' });

      const name = normalizeSavedProcessorName(request.body?.name ?? existing.name);
      db.update(savedAiProcessors).set({ name }).where(eq(savedAiProcessors.id, existing.id)).run();

      const updated = db.select().from(savedAiProcessors).where(eq(savedAiProcessors.id, existing.id)).get()!;
      return reply.send(toSavedProcessorOut(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/saved-processors/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select({ id: savedAiProcessors.id })
        .from(savedAiProcessors)
        .where(and(eq(savedAiProcessors.id, request.params.id), eq(savedAiProcessors.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved processor not found' });

      db.delete(savedAiProcessors).where(eq(savedAiProcessors.id, existing.id)).run();
      try { rmSync(aiProcessorThumbnailDir('saved', existing.id), { recursive: true, force: true }); } catch { /* best-effort cleanup */ }
      return reply.send({ ok: true });
    },
  );

  // Thumbnail upload/serve for a saved processor — same rationale as the effect variant (see
  // /saved/:id/thumbnail above), captured client-side via captureAiProcessorThumbnail.ts instead.
  app.post<{ Params: { id: string } }>(
    '/saved-processors/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select({ id: savedAiProcessors.id })
        .from(savedAiProcessors)
        .where(and(eq(savedAiProcessors.id, request.params.id), eq(savedAiProcessors.userId, userId)))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Saved processor not found' });

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const dir = aiProcessorThumbnailDir('saved', existing.id);
      mkdirSync(dir, { recursive: true });
      const thumbnailPath = join(dir, 'thumbnail.jpg');
      const tempThumbnailPath = join(dir, `thumbnail-upload-${nanoid()}.jpg`);
      try {
        await pipeline(data.file, createWriteStream(tempThumbnailPath));
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Thumbnail exceeds ${Math.floor(MAX_THUMBNAIL_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
      }
      try {
        if (existsSync(thumbnailPath)) rmSync(thumbnailPath, { force: true });
        renameSync(tempThumbnailPath, thumbnailPath);
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(500).send({ error: 'Failed to store thumbnail file' });
      }

      db.update(savedAiProcessors).set({ thumbnailPath }).where(eq(savedAiProcessors.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/saved-processors/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      const userId = request.userId!;
      const existing = db
        .select()
        .from(savedAiProcessors)
        .where(and(eq(savedAiProcessors.id, request.params.id), eq(savedAiProcessors.userId, userId)))
        .get();
      if (!existing?.thumbnailPath || !existsSync(existing.thumbnailPath)) {
        return reply.status(404).send({ error: 'Thumbnail not found' });
      }
      const stream = createReadStream(existing.thumbnailPath);
      stream.on('error', () => {});
      return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=86400').send(stream);
    },
  );

  // Admin-curated AI processors visible to every user — processor-step counterpart of /global
  // above. Public read (optionalAuth), admin-only write.
  app.get('/global-processors', { preHandler: optionalAuth }, async (_request, reply) => {
    const rows = db
      .select()
      .from(globalAiProcessors)
      .orderBy(desc(globalAiProcessors.createdAt))
      .all();
    return reply.send({ items: rows.map(toGlobalProcessorOut) });
  });

  app.post<{ Body: SaveGlobalProcessorBody }>(
    '/global-processors',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.userId!;
      const code = request.body?.code;
      if (!code || code.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'code is required and must not exceed the size limit' });
      }
      // See the /global effect POST handler above — a global processor also runs for every user.
      const codeValidation = validateGeneratedCode(code, 'process');
      if (!codeValidation.ok) {
        return reply.status(400).send({ error: `code failed validation: ${codeValidation.reason}` });
      }
      if (typeof request.body?.paramSchema !== 'object' || request.body.paramSchema === null || Array.isArray(request.body.paramSchema)) {
        return reply.status(400).send({ error: 'paramSchema must be an object' });
      }
      // See the effect /saved POST handler above — same sanitize-not-just-size-cap rationale.
      const paramSchema = sanitizeStoredParamSchema(request.body.paramSchema);
      const paramSchemaJson = JSON.stringify(paramSchema);
      if (paramSchemaJson.length > MAX_SAVED_PROCESSOR_PARAM_SCHEMA_JSON_LENGTH) {
        return reply.status(400).send({ error: 'paramSchema is too large' });
      }

      const id = nanoid();
      const now = Date.now();
      db.insert(globalAiProcessors)
        .values({
          id,
          name: normalizeSavedProcessorName(request.body?.name),
          code,
          paramSchema: paramSchemaJson,
          font: normalizeSavedProcessorFont(request.body?.font),
          customPalette: normalizeSavedProcessorCustomPalette(request.body?.customPalette),
          useCustomPalette: request.body?.useCustomPalette === true,
          createdByUserId: userId,
          createdAt: now,
        })
        .run();

      const created = db.select().from(globalAiProcessors).where(eq(globalAiProcessors.id, id)).get()!;
      return reply.status(201).send(toGlobalProcessorOut(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameGlobalProcessorBody }>(
    '/global-processors/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(globalAiProcessors)
        .where(eq(globalAiProcessors.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global processor not found' });

      const name = normalizeSavedProcessorName(request.body?.name ?? existing.name);
      db.update(globalAiProcessors).set({ name }).where(eq(globalAiProcessors.id, existing.id)).run();

      const updated = db.select().from(globalAiProcessors).where(eq(globalAiProcessors.id, existing.id)).get()!;
      return reply.send(toGlobalProcessorOut(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/global-processors/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select({ id: globalAiProcessors.id })
        .from(globalAiProcessors)
        .where(eq(globalAiProcessors.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global processor not found' });

      db.delete(globalAiProcessors).where(eq(globalAiProcessors.id, existing.id)).run();
      try { rmSync(aiProcessorThumbnailDir('global', existing.id), { recursive: true, force: true }); } catch { /* best-effort cleanup */ }
      return reply.send({ ok: true });
    },
  );

  app.post<{ Params: { id: string } }>(
    '/global-processors/:id/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select({ id: globalAiProcessors.id })
        .from(globalAiProcessors)
        .where(eq(globalAiProcessors.id, request.params.id))
        .get();
      if (!existing) return reply.status(404).send({ error: 'Global processor not found' });

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const dir = aiProcessorThumbnailDir('global', existing.id);
      mkdirSync(dir, { recursive: true });
      const thumbnailPath = join(dir, 'thumbnail.jpg');
      const tempThumbnailPath = join(dir, `thumbnail-upload-${nanoid()}.jpg`);
      try {
        await pipeline(data.file, createWriteStream(tempThumbnailPath));
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Thumbnail exceeds ${Math.floor(MAX_THUMBNAIL_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
      }
      try {
        if (existsSync(thumbnailPath)) rmSync(thumbnailPath, { force: true });
        renameSync(tempThumbnailPath, thumbnailPath);
      } catch {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return reply.status(500).send({ error: 'Failed to store thumbnail file' });
      }

      db.update(globalAiProcessors).set({ thumbnailPath }).where(eq(globalAiProcessors.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>('/global-processors/:id/thumbnail', { preHandler: optionalAuth }, async (request, reply) => {
    const existing = db
      .select()
      .from(globalAiProcessors)
      .where(eq(globalAiProcessors.id, request.params.id))
      .get();
    if (!existing?.thumbnailPath || !existsSync(existing.thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }
    const stream = createReadStream(existing.thumbnailPath);
    stream.on('error', () => {});
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'public, max-age=86400').send(stream);
  });
}

/** Re-validates the stored JSON the same way a fresh generation would — cheap, and guards against
 * the stored shape ever going stale relative to sanitizePalette.ts's rules. */
function parseStoredPalette(raw: string | null): string | string[] | undefined {
  if (!raw) return undefined;
  try {
    return sanitizePalette(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

/** Same re-validation as `parseStoredPalette`, constrained to the array shape — a saved
 * processor's `customPalette` is always a concrete color list, never a preset-name reference. */
function parseStoredCustomPalette(raw: string | null): string[] | undefined {
  const parsed = parseStoredPalette(raw);
  return Array.isArray(parsed) ? parsed : undefined;
}

type SavedAiEffectRow = typeof savedAiEffects.$inferSelect;

function toSavedEffectOut(row: SavedAiEffectRow) {
  let paramSchema: unknown = {};
  try {
    paramSchema = JSON.parse(row.paramSchema);
  } catch {
    paramSchema = {};
  }
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    code: row.code,
    paramSchema,
    defaultPalette: parseStoredPalette(row.defaultPalette),
    thumbnailUrl: row.thumbnailPath ? `/api/ai-effects/saved/${row.id}/thumbnail` : undefined,
    createdAt: row.createdAt,
  };
}

type GlobalAiEffectRow = typeof globalAiEffects.$inferSelect;

function toGlobalEffectOut(row: GlobalAiEffectRow) {
  let paramSchema: unknown = {};
  try {
    paramSchema = JSON.parse(row.paramSchema);
  } catch {
    paramSchema = {};
  }
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    icon: row.icon,
    code: row.code,
    paramSchema,
    defaultPalette: parseStoredPalette(row.defaultPalette),
    thumbnailUrl: row.thumbnailPath ? `/api/ai-effects/global/${row.id}/thumbnail` : undefined,
    createdAt: row.createdAt,
  };
}

type SavedAiProcessorRow = typeof savedAiProcessors.$inferSelect;

function toSavedProcessorOut(row: SavedAiProcessorRow) {
  let paramSchema: unknown = {};
  try {
    paramSchema = JSON.parse(row.paramSchema);
  } catch {
    paramSchema = {};
  }
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    code: row.code,
    paramSchema,
    font: row.font ?? undefined,
    customPalette: parseStoredCustomPalette(row.customPalette),
    useCustomPalette: row.useCustomPalette,
    thumbnailUrl: row.thumbnailPath ? `/api/ai-effects/saved-processors/${row.id}/thumbnail` : undefined,
    createdAt: row.createdAt,
  };
}

type GlobalAiProcessorRow = typeof globalAiProcessors.$inferSelect;

function toGlobalProcessorOut(row: GlobalAiProcessorRow) {
  let paramSchema: unknown = {};
  try {
    paramSchema = JSON.parse(row.paramSchema);
  } catch {
    paramSchema = {};
  }
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    paramSchema,
    font: row.font ?? undefined,
    customPalette: parseStoredCustomPalette(row.customPalette),
    useCustomPalette: row.useCustomPalette,
    thumbnailUrl: row.thumbnailPath ? `/api/ai-effects/global-processors/${row.id}/thumbnail` : undefined,
    createdAt: row.createdAt,
  };
}
