import type { FastifyInstance } from 'fastify';
import { optionalAuth } from '../auth/middleware.js';
import { recordClientError, type ClientErrorSource } from './store.js';

const ONE_MINUTE_MS = 60 * 1000;
const RATE_LIMIT_MAX = 40;
const RATE_LIMIT_WINDOW_MS = 10 * ONE_MINUTE_MS;

const MAX_MESSAGE_LENGTH = 2000;
const MAX_STACK_LENGTH = 8000;
const MAX_URL_LENGTH = 500;
const MAX_USER_AGENT_LENGTH = 300;

const VALID_SOURCES: readonly ClientErrorSource[] = ['window_error', 'unhandled_rejection', 'react_boundary'];

const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const key = `client-errors:${ip}`;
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

interface ReportBody {
  message?: string;
  stack?: string;
  source?: string;
  url?: string;
  userAgent?: string;
}

export default async function clientErrorRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: ReportBody }>('/', { preHandler: [optionalAuth] }, async (request, reply) => {
    if (isRateLimited(request.ip)) {
      reply.header('Retry-After', Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));
      return reply.status(429).send({ error: 'Too many requests' });
    }

    const body = request.body ?? {};
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_LENGTH) : '';
    const source = VALID_SOURCES.includes(body.source as ClientErrorSource) ? (body.source as ClientErrorSource) : null;
    const url = typeof body.url === 'string' ? body.url.trim().slice(0, MAX_URL_LENGTH) : '';
    const userAgent = typeof body.userAgent === 'string' ? body.userAgent.trim().slice(0, MAX_USER_AGENT_LENGTH) : '';
    const stack = typeof body.stack === 'string' && body.stack.trim() ? body.stack.trim().slice(0, MAX_STACK_LENGTH) : null;

    if (!message || !source || !url || !userAgent) {
      return reply.status(400).send({ error: 'message, source, url and userAgent are required' });
    }

    recordClientError({ message, stack, source, url, userAgent, userId: request.userId ?? null });

    return reply.status(202).send({ ok: true });
  });
}
