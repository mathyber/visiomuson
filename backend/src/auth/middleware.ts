import type { FastifyRequest, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { verifyAccessToken, verifyRefreshToken } from './jwt.js';
import { formatBanErrorMessage, isUserBlockedNow, normalizeBanState, parseUserRole, type UserRole } from './userAccess.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string | null;
    userRole: UserRole | null;
  }
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  request.userId = null;
  request.userRole = null;

  const hydrateUserContext = (userId: string): boolean => {
    const user = db
      .select({
        id: users.id,
        role: users.role,
        banPermanent: users.banPermanent,
        bannedUntil: users.bannedUntil,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    if (!user) {
      void reply.status(401).send({ error: 'User not found' });
      return false;
    }

    const normalized = normalizeBanState({
      id: user.id,
      banPermanent: user.banPermanent,
      bannedUntil: user.bannedUntil,
    });
    if (isUserBlockedNow(normalized)) {
      void reply.status(403).send({
        error: formatBanErrorMessage(normalized),
        errorCode: 'USER_BANNED',
      });
      return false;
    }

    request.userId = user.id;
    request.userRole = parseUserRole(user.role);
    return true;
  };

  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const refreshToken = request.cookies?.refreshToken;
    if (!refreshToken) {
      await reply.status(401).send({ error: 'Unauthorized' });
      return;
    }
    try {
      const payload = await verifyRefreshToken(refreshToken);
      hydrateUserContext(payload.userId);
      return;
    } catch {
      await reply.status(401).send({ error: 'Invalid or expired token' });
      return;
    }
  }

  const token = authHeader.slice(7);
  try {
    const payload = await verifyAccessToken(token);
    hydrateUserContext(payload.userId);
  } catch {
    await reply.status(401).send({ error: 'Invalid or expired token' });
  }
}

export async function optionalAuth(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  request.userId = null;
  request.userRole = null;

  const hydrateUserContext = (userId: string) => {
    const user = db
      .select({
        id: users.id,
        role: users.role,
        banPermanent: users.banPermanent,
        bannedUntil: users.bannedUntil,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get();
    if (!user) return;

    const normalized = normalizeBanState({
      id: user.id,
      banPermanent: user.banPermanent,
      bannedUntil: user.bannedUntil,
    });
    if (isUserBlockedNow(normalized)) return;

    request.userId = user.id;
    request.userRole = parseUserRole(user.role);
  };

  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const refreshToken = request.cookies?.refreshToken;
    if (!refreshToken) return;
    try {
      const payload = await verifyRefreshToken(refreshToken);
      hydrateUserContext(payload.userId);
    } catch {
      // ignore invalid refresh token
    }
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = await verifyAccessToken(token);
    hydrateUserContext(payload.userId);
  } catch {
    // Silently ignore invalid token for optional auth
  }
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.userId) {
    await reply.status(401).send({ error: 'Unauthorized' });
    return;
  }
  if (request.userRole !== 'admin') {
    await reply.status(403).send({ error: 'Admin access required' });
  }
}
