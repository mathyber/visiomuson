import type { FastifyInstance } from 'fastify';
import { authenticate, requireVerifiedEmail, requireAiEffectsAccess } from '../auth/middleware.js';
import { getAiEffectsSettings } from './settings.js';
import { openAiProvider, moderateEffectPrompt } from './providers/openai.js';
import { validateGeneratedCode } from './validateGeneratedCode.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = ONE_DAY_MS;
const MAX_PROMPT_LENGTH = 500;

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

interface GenerateBody {
  prompt?: string;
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

      const moderation = await moderateEffectPrompt(prompt);
      if (moderation.flagged) {
        request.log.warn({ userId }, '[ai-effects] Prompt flagged by moderation');
        return reply.status(422).send({ error: 'Prompt was rejected by content moderation' });
      }

      let rawCode: string;
      try {
        rawCode = await openAiProvider.generateEffectCode(prompt);
      } catch (err) {
        request.log.error({ err, userId }, '[ai-effects] Generation request failed');
        return reply.status(502).send({ error: 'Failed to generate effect. Try again later.' });
      }

      const code = stripMarkdownFences(rawCode);
      const validation = validateGeneratedCode(code);
      if (!validation.ok) {
        request.log.warn({ userId, reason: validation.reason }, '[ai-effects] Generated code rejected');
        return reply.status(422).send({ error: 'Generated effect failed validation. Try rephrasing your prompt.' });
      }

      request.log.info({ userId, promptLength: prompt.length }, '[ai-effects] Generated effect accepted');
      return reply.send({ code });
    },
  );
}
