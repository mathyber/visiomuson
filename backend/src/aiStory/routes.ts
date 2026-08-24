import type { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { authenticate, requireVerifiedEmail, requireAiEffectsAccess, requireBatchPipelineAccess } from '../auth/middleware.js';
import { getAiEffectsSettings } from '../aiEffects/settings.js';
import { config } from '../config.js';
import { openAiStoryProvider, moderateStoryInput } from './providers/openai.js';
import { recordGeneration } from '../aiEffects/generationLog.js';
import type { StorySegmentIn } from './types.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
// A single call here can — worst case, if the model ignores the system prompt's reuse guidance —
// fan out into up to MAX_SEGMENTS calls to /api/ai-effects/generate on the client afterward
// (systemPrompt.ts asks for a small rotating set of ~3-8 reused effects even across many short
// scenes, so the realistic fan-out is far lower). Still the point in the pipeline worth throttling
// hardest, well below aiEffects' own 20/day.
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = ONE_DAY_MS;

// Raised alongside systemPrompt.ts's shift to short (3-10s), frequently-cut scenes — a fast-cut
// edit needs more scene slots to cover the same track length than the old 15-45s-per-scene pacing.
const MAX_SEGMENTS = 90;
const MAX_TRACK_NAME_LENGTH = 200;
const MAX_DURATION_SEC = 60 * 60; // 1 hour — sane upper bound, not a real product limit
const MAX_LOGGED_SCENES_JSON_LENGTH = 40_000;

const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const key = `ai-story:${userId}`;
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

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

interface GenerateBody {
  trackName?: string;
  durationSec?: number;
  segments?: unknown;
}

/** Validates the client-computed segment stats (see frontend/src/analysis/highlightDetection.ts's
 * summarizeSegments) — normalizes/clamps numeric fields rather than rejecting on minor float
 * drift, but rejects on structural problems (wrong index sequence, non-finite numbers). */
function validateSegments(raw: unknown, durationSec: number): { ok: true; segments: StorySegmentIn[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'segments must be a non-empty array' };
  }
  if (raw.length > MAX_SEGMENTS) {
    return { ok: false, error: `segments exceeds the maximum of ${MAX_SEGMENTS}` };
  }

  const segments: StorySegmentIn[] = [];
  let prevEnd = 0;
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i];
    if (typeof s !== 'object' || s === null) return { ok: false, error: `segment ${i} was not an object` };
    const entry = s as Record<string, unknown>;
    const { index, startSec, endSec, energyAvg, energyPeak, onsetDensity, noveltyEdge } = entry;
    if (index !== i) return { ok: false, error: `segment ${i} had index ${String(index)}, expected ${i}` };
    if (typeof startSec !== 'number' || typeof endSec !== 'number' || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
      return { ok: false, error: `segment ${i} had an invalid time range` };
    }
    if (startSec < prevEnd - 0.5 || startSec > prevEnd + 0.5) {
      return { ok: false, error: `segment ${i} did not continue directly from the previous segment` };
    }
    if (endSec > durationSec + 0.5) {
      return { ok: false, error: `segment ${i} extended past durationSec` };
    }
    for (const [key, value] of [['energyAvg', energyAvg], ['energyPeak', energyPeak], ['onsetDensity', onsetDensity], ['noveltyEdge', noveltyEdge]] as const) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { ok: false, error: `segment ${i} had a non-numeric ${key}` };
      }
    }
    segments.push({
      index: i,
      startSec,
      endSec,
      energyAvg: clamp01(energyAvg as number),
      energyPeak: clamp01(energyPeak as number),
      onsetDensity: clamp01(onsetDensity as number),
      noveltyEdge: clamp01(noveltyEdge as number),
    });
    prevEnd = endSec;
  }
  return { ok: true, segments };
}

export default async function aiStoryRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: GenerateBody }>(
    '/generate',
    { preHandler: [authenticate, requireVerifiedEmail, requireAiEffectsAccess, requireBatchPipelineAccess] },
    async (request, reply) => {
      if (!getAiEffectsSettings().openaiApiKey) {
        return reply.status(503).send({ error: 'AI story generation is not configured' });
      }

      const durationSec = request.body?.durationSec;
      if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0 || durationSec > MAX_DURATION_SEC) {
        return reply.status(400).send({ error: 'durationSec must be a positive number' });
      }

      const trackName = typeof request.body?.trackName === 'string' && request.body.trackName.trim()
        ? request.body.trackName.trim().slice(0, MAX_TRACK_NAME_LENGTH)
        : null;

      const segmentsResult = validateSegments(request.body?.segments, durationSec);
      if (!segmentsResult.ok) {
        return reply.status(400).send({ error: segmentsResult.error });
      }

      const userId = request.userId!;
      if (request.userRole !== 'admin' && isRateLimited(userId)) {
        reply.header('Retry-After', Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));
        return reply.status(429).send({ error: 'Too many story generation requests. Try again later.' });
      }

      const groupId = nanoid();
      const promptSummary = trackName ?? `${segmentsResult.segments.length} segments, ${Math.round(durationSec)}s`;

      // No admin-editable model choice for AI Story (see providers/openai.ts's own doc comment) —
      // always this same bootstrap default, logged here just like aiEffects/routes.ts logs
      // whichever catalog model it used.
      const modelProvider = 'openai';
      const model = config.aiEffectModel;

      const moderation = await moderateStoryInput(trackName);
      if (moderation.flagged) {
        recordGeneration({ userId, kind: 'story', target: 'effect', groupId, attemptNumber: 1, prompt: promptSummary, instruction: null, code: null, paramSchema: null, outcome: 'moderation_rejected', modelProvider, model });
        return reply.status(422).send({ error: 'Track name was rejected by content moderation' });
      }

      let scenes;
      try {
        ({ scenes } = await openAiStoryProvider.generateStory({ trackName, durationSec, segments: segmentsResult.segments }));
      } catch (err) {
        request.log.error({ err, userId }, '[ai-story] Story generation failed');
        recordGeneration({ userId, kind: 'story', target: 'effect', groupId, attemptNumber: 1, prompt: promptSummary, instruction: null, code: null, paramSchema: null, outcome: 'generation_failed', modelProvider, model });
        return reply.status(502).send({ error: 'Failed to generate story. Try again later.' });
      }

      const scenesJson = JSON.stringify(scenes);
      recordGeneration({
        userId,
        kind: 'story',
        target: 'effect',
        groupId,
        attemptNumber: 1,
        prompt: promptSummary,
        instruction: null,
        code: scenesJson.length <= MAX_LOGGED_SCENES_JSON_LENGTH ? scenesJson : scenesJson.slice(0, MAX_LOGGED_SCENES_JSON_LENGTH),
        paramSchema: null,
        outcome: 'ok',
        modelProvider,
        model,
      });

      return reply.send({ scenes });
    },
  );
}
