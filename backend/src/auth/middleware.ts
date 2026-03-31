import type { FastifyRequest, FastifyReply } from 'fastify';
import { verifyAccessToken, verifyRefreshToken } from './jwt.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string | null;
  }
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const refreshToken = request.cookies?.refreshToken;
    if (!refreshToken) {
      await reply.status(401).send({ error: 'Unauthorized' });
      return;
    }
    try {
      const payload = await verifyRefreshToken(refreshToken);
      request.userId = payload.userId;
      return;
    } catch {
      await reply.status(401).send({ error: 'Invalid or expired token' });
      return;
    }
  }

  const token = authHeader.slice(7);
  try {
    const payload = await verifyAccessToken(token);
    request.userId = payload.userId;
  } catch {
    await reply.status(401).send({ error: 'Invalid or expired token' });
  }
}

export async function optionalAuth(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  request.userId = null;

  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const refreshToken = request.cookies?.refreshToken;
    if (!refreshToken) return;
    try {
      const payload = await verifyRefreshToken(refreshToken);
      request.userId = payload.userId;
    } catch {
      // ignore invalid refresh token
    }
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = await verifyAccessToken(token);
    request.userId = payload.userId;
  } catch {
    // Silently ignore invalid token for optional auth
  }
}
