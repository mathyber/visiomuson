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
    userEmailVerified: boolean | null;
  }
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  request.userId = null;
  request.userRole = null;
  request.userEmailVerified = null;

  const hydrateUserContext = (userId: string): boolean => {
    const user = db
      .select({
        id: users.id,
        role: users.role,
        emailVerified: users.emailVerified,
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
    request.userEmailVerified = user.emailVerified;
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
  request.userEmailVerified = null;

  const hydrateUserContext = (userId: string) => {
    const user = db
      .select({
        id: users.id,
        role: users.role,
        emailVerified: users.emailVerified,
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
    request.userEmailVerified = user.emailVerified;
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

export async function requireAiEffectsAccess(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.userId) {
    await reply.status(401).send({ error: 'Unauthorized' });
    return;
  }
  if (request.userRole === 'admin') {
    return;
  }
  const user = db
    .select({ aiEffectsEnabled: users.aiEffectsEnabled })
    .from(users)
    .where(eq(users.id, request.userId))
    .get();
  if (!user?.aiEffectsEnabled) {
    await reply.status(403).send({
      error: 'AI effect generation is not enabled for this account.',
      errorCode: 'AI_EFFECTS_NOT_ENABLED',
    });
  }
}

/** Gates the AI Story endpoint (aiStory/routes.ts), which piggybacks on requireAiEffectsAccess
 * for auth but has its own separate frontend visibility flag — the AI Story tab only shows when
 * batchPipelineEnabled ("Experimental features") is set (AppPage.tsx), since the feature is
 * shelved/unfinished independent of general AI-effects access. Without this check, opening
 * aiEffectsEnabled up broadly would make this route callable by any verified user directly,
 * bypassing the tab's UI-only gate. */
export async function requireBatchPipelineAccess(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.userId) {
    await reply.status(401).send({ error: 'Unauthorized' });
    return;
  }
  if (request.userRole === 'admin') {
    return;
  }
  const user = db
    .select({ batchPipelineEnabled: users.batchPipelineEnabled })
    .from(users)
    .where(eq(users.id, request.userId))
    .get();
  if (!user?.batchPipelineEnabled) {
    await reply.status(403).send({
      error: 'This feature is not enabled for this account.',
      errorCode: 'BATCH_PIPELINE_NOT_ENABLED',
    });
  }
}

export async function requireVerifiedEmail(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.userId) {
    await reply.status(401).send({ error: 'Unauthorized' });
    return;
  }
  if (request.userRole === 'admin') {
    return;
  }
  if (!request.userEmailVerified) {
    await reply.status(403).send({
      error: 'Please verify your email before using app features.',
      errorCode: 'EMAIL_NOT_VERIFIED',
    });
  }
}
