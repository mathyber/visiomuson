import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { eq, sql } from 'drizzle-orm';
import { existsSync, readdirSync, statSync } from 'fs';
import { extname, join } from 'path';
import { db } from '../db/client.js';
import { projects, users } from '../db/schema.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt.js';
import { authenticate } from './middleware.js';
import { sendEmailChangeVerificationEmail, sendVerificationEmail, sendPasswordResetEmail } from './email.js';
import { deleteUserAccountData } from './userDeletion.js';
import { formatBanErrorMessage, isUserBlockedNow, normalizeBanState } from './userAccess.js';
import { verifyTurnstileToken } from './turnstile.js';
import { config } from '../config.js';
import { audioContentTypeForExt } from '../uploads/audioValidation.js';
import { resolveProjectAudioDiskPath } from '../projects/projectAudio.js';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const ONE_MINUTE_MS = 60 * 1000;

interface RegisterBody {
  email: string;
  password: string;
  captchaToken?: string;
}

interface LoginBody {
  email: string;
  password: string;
}

interface PatchMeBody {
  adminOperationalEmails?: boolean;
}

interface ChangeEmailBody {
  newEmail: string;
  password: string;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

interface RateLimitOptions {
  keyPrefix: string;
  max: number;
  windowMs: number;
  keyFn: (request: {
    ip: string;
    body?: unknown;
    cookies: Record<string, string | undefined>;
  }) => string[];
}

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24 * 30, // 30 days in seconds
  secure: process.env.NODE_ENV === 'production',
};

const rateLimitBuckets = new Map<string, RateLimitBucket>();

interface ExportFileMeta {
  fileName: string;
  sizeBytes: number;
  contentType: string;
  downloadPath: string;
}

interface ExportProjectPayload {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: unknown;
  audio: ExportFileMeta | null;
  thumbnail: ExportFileMeta | null;
  images: ExportFileMeta[];
}

function safeParseJson(value: string | null | undefined): unknown {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function safeFileSize(filePath: string | null | undefined): number | null {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const st = statSync(filePath);
    return st.isFile() ? st.size : null;
  } catch {
    return null;
  }
}

function imageContentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.svg': return 'image/svg+xml';
    default: return 'application/octet-stream';
  }
}

function listProjectImagesForExport(userId: string, projectId: string): ExportFileMeta[] {
  const imagesDir = join(config.uploadsDir, userId, projectId, 'images');
  if (!existsSync(imagesDir)) return [];

  const out: ExportFileMeta[] = [];
  for (const name of readdirSync(imagesDir)) {
    const filePath = join(imagesDir, name);
    const sizeBytes = safeFileSize(filePath);
    if (sizeBytes === null) continue;
    out.push({
      fileName: name,
      sizeBytes,
      contentType: imageContentTypeForExt(extname(name)),
      downloadPath: `/api/projects/${projectId}/images/${encodeURIComponent(name)}`,
    });
  }

  out.sort((a, b) => a.fileName.localeCompare(b.fileName));
  return out;
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return normalized || null;
}

function cleanupRateLimitBucket(key: string, now: number): RateLimitBucket {
  const existing = rateLimitBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 0, resetAt: now };
    rateLimitBuckets.set(key, fresh);
    return fresh;
  }
  return existing;
}

function createRateLimitPreHandler({ keyPrefix, max, windowMs, keyFn }: RateLimitOptions) {
  return async (
    request: {
      ip: string;
      body?: unknown;
      cookies: Record<string, string | undefined>;
    },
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

const registerRateLimit = createRateLimitPreHandler({
  keyPrefix: 'auth-register',
  max: 5,
  windowMs: 15 * ONE_MINUTE_MS,
  keyFn: (request) => {
    const body = request.body as RegisterBody | undefined;
    const email = normalizeEmail(body?.email);
    return email ? [`ip:${request.ip}`, `email:${email}`] : [`ip:${request.ip}`];
  },
});

const loginRateLimit = createRateLimitPreHandler({
  keyPrefix: 'auth-login',
  max: 10,
  windowMs: 15 * ONE_MINUTE_MS,
  keyFn: (request) => {
    const body = request.body as LoginBody | undefined;
    const email = normalizeEmail(body?.email);
    return email ? [`ip:${request.ip}`, `email:${email}`] : [`ip:${request.ip}`];
  },
});

const refreshRateLimit = createRateLimitPreHandler({
  keyPrefix: 'auth-refresh',
  max: 30,
  windowMs: ONE_MINUTE_MS,
  keyFn: (request) => {
    const token = request.cookies.refreshToken;
    return token ? [`ip:${request.ip}`, `token:${token}`] : [`ip:${request.ip}`];
  },
});

function serializeSessionUser(user: typeof users.$inferSelect) {
  const base = {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    pendingEmail: user.pendingEmail,
    role: user.role,
    bannedUntil: user.bannedUntil,
    batchPipelineEnabled: user.batchPipelineEnabled,
    aiEffectsEnabled: user.aiEffectsEnabled,
  };
  if (user.role === 'admin') {
    return { ...base, adminOperationalEmails: user.adminOperationalEmails };
  }
  return base;
}

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /register
  app.post<{ Body: RegisterBody }>('/register', { preHandler: [registerRateLimit] }, async (request, reply) => {
    const { email, password, captchaToken } = request.body ?? {};

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.status(400).send({ error: 'Valid email is required' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters' });
    }

    const captchaOk = await verifyTurnstileToken(captchaToken, request.ip);
    if (!captchaOk) {
      return reply.status(400).send({ error: 'Captcha verification failed', errorCode: 'CAPTCHA_FAILED' });
    }

    const existing = db.select().from(users).where(eq(users.email, email)).get();
    if (existing) {
      return reply.status(409).send({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const id = nanoid();
    const now = Date.now();

    const adminCount = db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.role, 'admin'))
      .get()?.count ?? 0;
    const role = adminCount === 0 ? 'admin' : 'user';

    // aiEffectsEnabled is set explicitly rather than left to the column's own default: AI effects
    // is on by default for everyone now, but SQLite can't ALTER COLUMN a default in place, so the
    // literal DEFAULT clause on the column itself is still 0 from when this was an allowlist (see
    // 0033_ai_effects_default_enabled.sql) — this is the only users insert path, so this is enough.
    db.insert(users).values({ id, email, passwordHash, role, createdAt: now, aiEffectsEnabled: true }).run();
    const created = db.select().from(users).where(eq(users.id, id)).get();
    if (!created) {
      return reply.status(500).send({ error: 'Registration failed' });
    }

    const accessToken = await signAccessToken(id);
    const refreshToken = await signRefreshToken(id);

    reply.setCookie('refreshToken', refreshToken, COOKIE_OPTS);
    return reply.status(201).send({
      user: serializeSessionUser(created),
      accessToken,
    });
  });

  // POST /login
  app.post<{ Body: LoginBody }>('/login', { preHandler: [loginRateLimit] }, async (request, reply) => {
    const { email, password } = request.body ?? {};

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }

    const user = db.select().from(users).where(eq(users.email, email)).get();
    if (!user) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const normalizedBanState = normalizeBanState({
      id: user.id,
      banPermanent: user.banPermanent,
      bannedUntil: user.bannedUntil,
    });
    if (isUserBlockedNow(normalizedBanState)) {
      return reply.status(403).send({
        error: formatBanErrorMessage(normalizedBanState),
        errorCode: 'USER_BANNED',
      });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const accessToken = await signAccessToken(user.id);
    const refreshToken = await signRefreshToken(user.id);

    reply.setCookie('refreshToken', refreshToken, COOKIE_OPTS);
    return reply.send({
      user: serializeSessionUser(user),
      accessToken,
    });
  });

  // POST /logout
  app.post('/logout', async (_request, reply) => {
    reply.clearCookie('refreshToken', { path: '/' });
    return reply.send({ ok: true });
  });

  // POST /refresh
  app.post('/refresh', { preHandler: [refreshRateLimit] }, async (request, reply) => {
    const token = request.cookies.refreshToken;
    if (!token) {
      return reply.status(401).send({ error: 'No refresh token' });
    }

    let userId: string;
    try {
      const payload = await verifyRefreshToken(token);
      userId = payload.userId;
    } catch {
      return reply.status(401).send({ error: 'Invalid refresh token' });
    }

    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      return reply.status(401).send({ error: 'User not found' });
    }

    const normalizedBanState = normalizeBanState({
      id: user.id,
      banPermanent: user.banPermanent,
      bannedUntil: user.bannedUntil,
    });
    if (isUserBlockedNow(normalizedBanState)) {
      reply.clearCookie('refreshToken', { path: '/' });
      return reply.status(403).send({
        error: formatBanErrorMessage(normalizedBanState),
        errorCode: 'USER_BANNED',
      });
    }

    const accessToken = await signAccessToken(userId);
    const newRefreshToken = await signRefreshToken(userId);

    reply.setCookie('refreshToken', newRefreshToken, COOKIE_OPTS);
    return reply.send({ accessToken });
  });

  // GET /me
  app.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }
    return reply.send({
      user: serializeSessionUser(user),
    });
  });

  // PATCH /me — admin-only preferences today (operational alert emails)
  app.patch<{ Body: PatchMeBody }>('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const body = request.body ?? {};
    if (typeof body.adminOperationalEmails !== 'boolean') {
      return reply.status(400).send({ error: 'adminOperationalEmails (boolean) is required' });
    }

    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }
    if (user.role !== 'admin') {
      return reply.status(403).send({ error: 'Only admins can update this setting' });
    }

    db.update(users).set({ adminOperationalEmails: body.adminOperationalEmails }).where(eq(users.id, userId)).run();
    const updated = db.select().from(users).where(eq(users.id, userId)).get();
    if (!updated) {
      return reply.status(500).send({ error: 'Update failed' });
    }
    return reply.send({ user: serializeSessionUser(updated) });
  });

  // GET /export-data — structured user data export.
  app.get('/export-data', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const user = db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        emailVerified: users.emailVerified,
        pendingEmail: users.pendingEmail,
        banPermanent: users.banPermanent,
        bannedUntil: users.bannedUntil,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get();
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const userProjects = db
      .select({
        id: projects.id,
        name: projects.name,
        audioFileName: projects.audioFileName,
        audioAssetId: projects.audioAssetId,
        thumbnailPath: projects.thumbnailPath,
        settings: projects.settings,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .where(eq(projects.userId, userId))
      .all();

    const projectsPayload: ExportProjectPayload[] = userProjects.map((project) => {
      const audioDiskPath = resolveProjectAudioDiskPath({
        audioAssetId: project.audioAssetId,
      });
      const audioSize = safeFileSize(audioDiskPath);
      const thumbnailSize = safeFileSize(project.thumbnailPath);
      const audioExt = extname(audioDiskPath ?? '');
      const audioFileName = project.audioFileName
        ?? (audioExt ? `audio${audioExt}` : 'audio.bin');

      const audioDownloadPath = project.audioAssetId
        ? `/api/audio-assets/${project.audioAssetId}/stream`
        : '';

      return {
        id: project.id,
        name: project.name,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        settings: safeParseJson(project.settings),
        audio: audioSize === null ? null : {
          fileName: audioFileName,
          sizeBytes: audioSize,
          contentType: audioContentTypeForExt(audioExt),
          downloadPath: audioDownloadPath,
        },
        thumbnail: thumbnailSize === null ? null : {
          fileName: 'thumbnail.jpg',
          sizeBytes: thumbnailSize,
          contentType: 'image/jpeg',
          downloadPath: `/api/projects/${project.id}/thumbnail`,
        },
        images: listProjectImagesForExport(userId, project.id),
      };
    });

    const now = new Date();
    const datePart = now.toISOString().slice(0, 10);
    const payload = {
      version: 1,
      exportedAt: now.toISOString(),
      policy: {
        includes: ['account profile', 'projects', 'project settings', 'project media metadata', 'project media download paths'],
        excludes: ['password hash', 'verification/reset tokens'],
      },
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        emailVerified: user.emailVerified,
        pendingEmail: user.pendingEmail,
        banPermanent: user.banPermanent,
        bannedUntil: user.bannedUntil,
      },
      projects: projectsPayload,
    };

    const fileName = `visiomuson-data-export-${datePart}.json`;
    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${fileName}"`);
    return reply.send(payload);
  });

  // POST /send-verification — (re)send verification email for the current user
  app.post('/send-verification', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) return reply.status(404).send({ error: 'User not found' });
    if (user.emailVerified) return reply.send({ ok: true });

    const token = nanoid(32);
    const expiry = Date.now() + TOKEN_TTL_MS;
    db.update(users)
      .set({ verificationToken: token, verificationTokenExpiry: expiry })
      .where(eq(users.id, userId))
      .run();

    try {
      await sendVerificationEmail(user.email, token);
    } catch (error) {
      request.log.error({ err: error, userId, email: user.email }, 'Failed to send verification email');
      return reply.status(502).send({ error: 'Failed to send verification email' });
    }

    return reply.send({ ok: true });
  });

  // POST /change-email/request — send confirmation link to a new email address
  app.post<{ Body: ChangeEmailBody }>(
    '/change-email/request',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { newEmail, password } = request.body ?? {};
      const trimmedEmail = typeof newEmail === 'string' ? newEmail.trim() : '';

      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        return reply.status(400).send({ error: 'Valid newEmail is required' });
      }
      if (!password || typeof password !== 'string') {
        return reply.status(400).send({ error: 'Password is required' });
      }

      const userId = request.userId!;
      const user = db.select().from(users).where(eq(users.id, userId)).get();
      if (!user) return reply.status(404).send({ error: 'User not found' });

      if (user.email.trim().toLowerCase() === trimmedEmail.toLowerCase()) {
        return reply.status(400).send({ error: 'New email must be different from your current email' });
      }

      const conflict = db.select({ id: users.id }).from(users).where(eq(users.email, trimmedEmail)).get();
      if (conflict && conflict.id !== userId) {
        return reply.status(409).send({ error: 'Email already registered' });
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Current password is incorrect' });

      const token = nanoid(32);
      const expiry = Date.now() + TOKEN_TTL_MS;
      db.update(users)
        .set({
          pendingEmail: trimmedEmail,
          pendingEmailVerificationToken: token,
          pendingEmailVerificationTokenExpiry: expiry,
        })
        .where(eq(users.id, userId))
        .run();

      try {
        await sendEmailChangeVerificationEmail(trimmedEmail, token);
      } catch (error) {
        db.update(users)
          .set({
            pendingEmail: null,
            pendingEmailVerificationToken: null,
            pendingEmailVerificationTokenExpiry: null,
          })
          .where(eq(users.id, userId))
          .run();
        request.log.error({ err: error, userId, email: trimmedEmail }, 'Failed to send email change verification');
        return reply.status(502).send({ error: 'Failed to send email change verification' });
      }

      return reply.send({ ok: true, pendingEmail: trimmedEmail });
    }
  );

  // POST /verify-email — validate token and mark email as verified
  app.post<{ Body: { token: string } }>('/verify-email', async (request, reply) => {
    const { token } = request.body ?? {};
    if (!token || typeof token !== 'string') {
      return reply.status(400).send({ error: 'Token is required' });
    }

    const verificationUser = db.select().from(users).where(eq(users.verificationToken, token)).get();
    if (verificationUser) {
      if (!verificationUser.verificationTokenExpiry || Date.now() > verificationUser.verificationTokenExpiry) {
        return reply.status(400).send({ error: 'Token expired' });
      }

      db.update(users)
        .set({ emailVerified: true, verificationToken: null, verificationTokenExpiry: null })
        .where(eq(users.id, verificationUser.id))
        .run();

      return reply.send({ ok: true, action: 'verified' as const });
    }

    const pendingEmailUser = db
      .select()
      .from(users)
      .where(eq(users.pendingEmailVerificationToken, token))
      .get();
    if (!pendingEmailUser || !pendingEmailUser.pendingEmail) {
      return reply.status(400).send({ error: 'Invalid token' });
    }
    if (
      !pendingEmailUser.pendingEmailVerificationTokenExpiry ||
      Date.now() > pendingEmailUser.pendingEmailVerificationTokenExpiry
    ) {
      return reply.status(400).send({ error: 'Token expired' });
    }

    const conflict = db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, pendingEmailUser.pendingEmail))
      .get();
    if (conflict && conflict.id !== pendingEmailUser.id) {
      return reply.status(409).send({ error: 'Email already registered' });
    }

    try {
      db.update(users)
        .set({
          email: pendingEmailUser.pendingEmail,
          emailVerified: true,
          verificationToken: null,
          verificationTokenExpiry: null,
          pendingEmail: null,
          pendingEmailVerificationToken: null,
          pendingEmailVerificationTokenExpiry: null,
        })
        .where(eq(users.id, pendingEmailUser.id))
        .run();
    } catch {
      return reply.status(409).send({ error: 'Email already registered' });
    }

    return reply.send({ ok: true, action: 'email_changed' as const });
  });

  // POST /forgot-password — send password reset link
  app.post<{ Body: { email: string } }>('/forgot-password', async (request, reply) => {
    const { email } = request.body ?? {};
    if (!email || typeof email !== 'string') {
      return reply.status(400).send({ error: 'Email is required' });
    }

    // Always return ok to not leak whether the email exists
    const user = db.select().from(users).where(eq(users.email, email)).get();
    if (user) {
      const token = nanoid(32);
      const expiry = Date.now() + TOKEN_TTL_MS;
      db.update(users)
        .set({ resetToken: token, resetTokenExpiry: expiry })
        .where(eq(users.id, user.id))
        .run();
      try {
        await sendPasswordResetEmail(user.email, token);
      } catch (error) {
        request.log.error({ err: error, email: user.email }, 'Failed to send password reset email');
      }
    }

    return reply.send({ ok: true });
  });

  // POST /reset-password — use reset token to set a new password
  app.post<{ Body: { token: string; newPassword: string } }>('/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body ?? {};
    if (!token || typeof token !== 'string') {
      return reply.status(400).send({ error: 'Token is required' });
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters' });
    }

    const user = db.select().from(users).where(eq(users.resetToken, token)).get();
    if (!user) return reply.status(400).send({ error: 'Invalid token' });
    if (!user.resetTokenExpiry || Date.now() > user.resetTokenExpiry) {
      return reply.status(400).send({ error: 'Token expired' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    db.update(users)
      .set({ passwordHash, resetToken: null, resetTokenExpiry: null })
      .where(eq(users.id, user.id))
      .run();

    return reply.send({ ok: true });
  });

  // POST /change-password — change password for authenticated user
  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    '/change-password',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { currentPassword, newPassword } = request.body ?? {};
      if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
        return reply.status(400).send({ error: 'currentPassword and newPassword are required' });
      }
      if (newPassword.length < 8) {
        return reply.status(400).send({ error: 'New password must be at least 8 characters' });
      }

      const userId = request.userId!;
      const user = db.select().from(users).where(eq(users.id, userId)).get();
      if (!user) return reply.status(404).send({ error: 'User not found' });

      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Current password is incorrect' });

      const passwordHash = await bcrypt.hash(newPassword, 10);
      db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run();

      return reply.send({ ok: true });
    }
  );

  // DELETE /account — permanently delete the current user's account and all associated data
  app.delete<{ Body: { password: string } }>(
    '/account',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { password } = request.body ?? {};
      if (!password || typeof password !== 'string') {
        return reply.status(400).send({ error: 'Password is required to confirm deletion' });
      }

      const userId = request.userId!;
      const user = db.select().from(users).where(eq(users.id, userId)).get();
      if (!user) return reply.status(404).send({ error: 'User not found' });

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Incorrect password' });

      if (user.role === 'admin') {
        const adminCount = db
          .select({ count: sql<number>`count(*)` })
          .from(users)
          .where(eq(users.role, 'admin'))
          .get()?.count ?? 0;
        if (adminCount <= 1) {
          return reply.status(409).send({ error: 'Cannot delete the last remaining admin account' });
        }
      }

      deleteUserAccountData(userId);

      // Clear auth cookie
      reply.clearCookie('refreshToken', { path: '/' });
      return reply.send({ ok: true });
    }
  );
}
