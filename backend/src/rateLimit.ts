// Small in-memory sliding-window-ish (fixed-window, per key) rate limiter — originally lived only
// in auth/routes.ts (register/login/refresh throttling), extracted here so other route modules
// (aiEffects/routes.ts) can reuse the same mechanism instead of hand-rolling another one. Good
// enough for a single-process deployment; would need a shared store (Redis etc.) behind multiple
// instances.

export interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitRequestShape {
  ip: string;
  body?: unknown;
  cookies: Record<string, string | undefined>;
  /** Set by auth/middleware.ts's `authenticate` preHandler (`string | null`, mirroring
   * FastifyRequest's own augmented type there) — only meaningful when this rate limiter's
   * preHandler is registered *after* `authenticate` in the same route's preHandler array. */
  userId?: string | null;
}

export interface RateLimitOptions {
  keyPrefix: string;
  max: number;
  windowMs: number;
  keyFn: (request: RateLimitRequestShape) => string[];
}

const rateLimitBuckets = new Map<string, RateLimitBucket>();

function cleanupRateLimitBucket(key: string, now: number): RateLimitBucket {
  const existing = rateLimitBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 0, resetAt: now };
    rateLimitBuckets.set(key, fresh);
    return fresh;
  }
  return existing;
}

export function createRateLimitPreHandler({ keyPrefix, max, windowMs, keyFn }: RateLimitOptions) {
  return async (
    request: RateLimitRequestShape,
    reply: {
      header: (name: string, value: string | number) => unknown;
      status: (code: number) => { send: (payload: unknown) => unknown };
    },
  ) => {
    const now = Date.now();
    const rawKeys = keyFn(request);
    const uniqueKeys = [...new Set(rawKeys.filter(Boolean).map((key) => `${keyPrefix}:${key}`))];

    if (uniqueKeys.length === 0) return;

    let retryAfterSeconds = 0;
    for (const key of uniqueKeys) {
      const bucket = cleanupRateLimitBucket(key, now);
      if (bucket.resetAt === now) {
        bucket.resetAt = now + windowMs;
      }

      if (bucket.count >= max) {
        retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil((bucket.resetAt - now) / 1000));
      }
    }

    if (retryAfterSeconds > 0) {
      reply.header('Retry-After', retryAfterSeconds);
      return reply.status(429).send({ error: 'Too many requests. Try again later.' });
    }

    for (const key of uniqueKeys) {
      const bucket = cleanupRateLimitBucket(key, now);
      if (bucket.resetAt === now) {
        bucket.resetAt = now + windowMs;
      }
      bucket.count += 1;
    }

    if (rateLimitBuckets.size > 10_000) {
      for (const [key, bucket] of rateLimitBuckets) {
        if (bucket.resetAt <= now) {
          rateLimitBuckets.delete(key);
        }
      }
    }
  };
}
