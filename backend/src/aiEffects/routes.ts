import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { authenticate, requireVerifiedEmail, requireAiEffectsAccess } from '../auth/middleware.js';
import { getAiEffectsSettings } from './settings.js';
import { openAiProvider, moderateEffectPrompt } from './providers/openai.js';
import { validateGeneratedCode } from './validateGeneratedCode.js';
import { sanitizeParamSchema, type ParamSchemaOut } from './sanitizeParamSchema.js';
import { recordGeneration, recordVerifyOutcome, type GenerationKind, type GenerationOutcome } from './generationLog.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = ONE_DAY_MS;
const MAX_PROMPT_LENGTH = 500;
const MAX_PREVIOUS_CODE_LENGTH = 8000;
// Bounds token/cost growth over a long editing session — only the most recent fixes are likely to
// still matter, and a client sending an oversized array is trivially capped rather than rejected.
const MAX_PRIOR_INSTRUCTIONS = 8;

// Refine shares the same daily quota as generate — same OpenAI cost, same abuse concern.
const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const key = `ai-effects:${userId}`;
  const existing = buckets.get(key);
  const bucket = !existing || existing.resetAt <= now
    ? { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS }
    : existing;

  if (bucket.count >= RATE_LIMIT_MAX) {
    buckets.set(key, bucket);
    return true;
  }

  bucket.count += 1;
  buckets.set(key, bucket);

  if (buckets.size > 10_000) {
    for (const [k, b] of buckets) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }

  return false;
}

function stripMarkdownFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  return fenced ? fenced[1].trim() : trimmed;
}

function sanitizePriorInstructions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().slice(0, MAX_PROMPT_LENGTH))
    .slice(-MAX_PRIOR_INSTRUCTIONS);
}

type GenerationResult =
  | { ok: true; id: string; code: string; paramSchema: ParamSchemaOut }
  | { ok: false; status: number; error: string; reason: Exclude<GenerationOutcome, 'ok'> };

interface LogContext {
  kind: GenerationKind;
  groupId: string;
  attemptNumber: number;
  prompt: string;
  instruction: string | null;
}

/** Shared moderate → call provider → strip fences → validate → sanitize-params pipeline for both
 * /generate and /refine. Persists a row via recordGeneration() at every exit point (not just
 * success) — the whole point of the admin generations log is to see rejections/failures too, not
 * just what eventually worked. */
async function moderateGenerateValidate(
  userId: string,
  moderationText: string,
  generate: () => Promise<{ code: string; rawParams: unknown }>,
  log: FastifyBaseLogger,
  ctx: LogContext,
): Promise<GenerationResult> {
  const moderation = await moderateEffectPrompt(moderationText);
  if (moderation.flagged) {
    log.warn({ userId }, '[ai-effects] Prompt flagged by moderation');
    recordGeneration({ userId, ...ctx, code: null, paramSchema: null, outcome: 'moderation_rejected' });
    return { ok: false, status: 422, error: 'Prompt was rejected by content moderation', reason: 'moderation_rejected' };
  }

  let generated: { code: string; rawParams: unknown };
  try {
    generated = await generate();
  } catch (err) {
    log.error({ err, userId }, '[ai-effects] Generation request failed');
    recordGeneration({ userId, ...ctx, code: null, paramSchema: null, outcome: 'generation_failed' });
    return { ok: false, status: 502, error: 'Failed to generate effect. Try again later.', reason: 'generation_failed' };
  }

  const code = stripMarkdownFences(generated.code);
  const validation = validateGeneratedCode(code);
  if (!validation.ok) {
    log.warn({ userId, reason: validation.reason }, '[ai-effects] Generated code rejected');
    recordGeneration({ userId, ...ctx, code, paramSchema: null, outcome: 'validation_rejected' });
    return { ok: false, status: 422, error: 'Generated effect failed validation. Try rephrasing your prompt.', reason: 'validation_rejected' };
  }

  const paramSchema = sanitizeParamSchema(generated.rawParams);
  log.info({ userId, paramCount: Object.keys(paramSchema).length }, '[ai-effects] Generated effect accepted');
  const id = recordGeneration({ userId, ...ctx, code, paramSchema, outcome: 'ok' });
  return { ok: true, id, code, paramSchema };
}

interface GenerateBody {
  prompt?: string;
  groupId?: string;
  attemptNumber?: number;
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
}

interface VerifyOutcomeBody {
  id?: string;
  status?: 'accepted' | 'rejected';
  reason?: string;
  kind?: 'compile' | 'runtime';
}

export default async function aiEffectsRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: GenerateBody }>(
    '/generate',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      if (!getAiEffectsSettings().openaiApiKey) {
        return reply.status(503).send({ error: 'AI effect generation is not configured' });
      }

      const prompt = request.body?.prompt?.trim();
      if (!prompt) {
        return reply.status(400).send({ error: 'prompt is required' });
      }
      if (prompt.length > MAX_PROMPT_LENGTH) {
        return reply.status(400).send({ error: `prompt exceeds ${MAX_PROMPT_LENGTH} characters` });
      }

      const userId = request.userId!;
      if (isRateLimited(userId)) {
        reply.header('Retry-After', Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));
        return reply.status(429).send({ error: 'Too many generation requests. Try again later.' });
      }

      const groupId = request.body?.groupId || nanoid();
      const attemptNumber = Number.isInteger(request.body?.attemptNumber) ? request.body!.attemptNumber! : 1;

      const outcome = await moderateGenerateValidate(
        userId,
        prompt,
        () => openAiProvider.generateEffectCode(prompt),
        request.log,
        { kind: 'generate', groupId, attemptNumber, prompt, instruction: null },
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error, reason: outcome.reason });
      return reply.send({ id: outcome.id, code: outcome.code, paramSchema: outcome.paramSchema });
    },
  );

  app.post<{ Body: RefineBody }>(
    '/refine',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess] },
    async (request, reply) => {
      if (!getAiEffectsSettings().openaiApiKey) {
        return reply.status(503).send({ error: 'AI effect generation is not configured' });
      }

      const originalPrompt = request.body?.originalPrompt?.trim();
      const previousCode = request.body?.previousCode;
      const instruction = request.body?.instruction?.trim();
      if (!originalPrompt || !previousCode || !instruction) {
        return reply.status(400).send({ error: 'originalPrompt, previousCode, and instruction are required' });
      }
      if (instruction.length > MAX_PROMPT_LENGTH) {
        return reply.status(400).send({ error: `instruction exceeds ${MAX_PROMPT_LENGTH} characters` });
      }
      if (previousCode.length > MAX_PREVIOUS_CODE_LENGTH) {
        return reply.status(400).send({ error: 'previousCode is too large' });
      }

      const userId = request.userId!;
      if (isRateLimited(userId)) {
        reply.header('Retry-After', Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));
        return reply.status(429).send({ error: 'Too many generation requests. Try again later.' });
      }

      const groupId = request.body?.groupId || nanoid();
      const attemptNumber = Number.isInteger(request.body?.attemptNumber) ? request.body!.attemptNumber! : 1;
      const priorInstructions = sanitizePriorInstructions(request.body?.priorInstructions);

      const outcome = await moderateGenerateValidate(
        userId,
        instruction,
        () => openAiProvider.refineEffectCode({ originalPrompt, previousCode, instruction, priorInstructions }),
        request.log,
        { kind: 'refine', groupId, attemptNumber, prompt: originalPrompt, instruction },
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error, reason: outcome.reason });
      return reply.send({ id: outcome.id, code: outcome.code, paramSchema: outcome.paramSchema });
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
}
