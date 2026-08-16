import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { authenticate, requireVerifiedEmail, requireAiEffectsAccess } from '../auth/middleware.js';
import { getAiEffectsSettings } from './settings.js';
import { openAiProvider, moderateEffectPrompt } from './providers/openai.js';
import { validateGeneratedCode } from './validateGeneratedCode.js';
import { sanitizeParamSchema, type ParamSchemaOut } from './sanitizeParamSchema.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = ONE_DAY_MS;
const MAX_PROMPT_LENGTH = 500;
const MAX_PREVIOUS_CODE_LENGTH = 8000;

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

type GenerationOutcome =
  | { ok: true; code: string; paramSchema: ParamSchemaOut }
  | { ok: false; status: number; error: string };

/** Shared moderate → call provider → strip fences → validate → sanitize-params pipeline for both /generate and /refine. */
async function moderateGenerateValidate(
  userId: string,
  moderationText: string,
  generate: () => Promise<{ code: string; rawParams: unknown }>,
  log: FastifyBaseLogger,
): Promise<GenerationOutcome> {
  const moderation = await moderateEffectPrompt(moderationText);
  if (moderation.flagged) {
    log.warn({ userId }, '[ai-effects] Prompt flagged by moderation');
    return { ok: false, status: 422, error: 'Prompt was rejected by content moderation' };
  }

  let generated: { code: string; rawParams: unknown };
  try {
    generated = await generate();
  } catch (err) {
    log.error({ err, userId }, '[ai-effects] Generation request failed');
    return { ok: false, status: 502, error: 'Failed to generate effect. Try again later.' };
  }

  const code = stripMarkdownFences(generated.code);
  const validation = validateGeneratedCode(code);
  if (!validation.ok) {
    log.warn({ userId, reason: validation.reason }, '[ai-effects] Generated code rejected');
    return { ok: false, status: 422, error: 'Generated effect failed validation. Try rephrasing your prompt.' };
  }

  const paramSchema = sanitizeParamSchema(generated.rawParams);
  log.info({ userId, paramCount: Object.keys(paramSchema).length }, '[ai-effects] Generated effect accepted');
  return { ok: true, code, paramSchema };
}

interface GenerateBody {
  prompt?: string;
}

interface RefineBody {
  originalPrompt?: string;
  previousCode?: string;
  instruction?: string;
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

      const outcome = await moderateGenerateValidate(
        userId,
        prompt,
        () => openAiProvider.generateEffectCode(prompt),
        request.log,
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error });
      return reply.send({ code: outcome.code, paramSchema: outcome.paramSchema });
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

      const outcome = await moderateGenerateValidate(
        userId,
        instruction,
        () => openAiProvider.refineEffectCode({ originalPrompt, previousCode, instruction }),
        request.log,
      );
      if (!outcome.ok) return reply.status(outcome.status).send({ error: outcome.error });
      return reply.send({ code: outcome.code, paramSchema: outcome.paramSchema });
    },
  );
}
