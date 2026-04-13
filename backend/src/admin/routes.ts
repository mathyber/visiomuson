import type { FastifyInstance } from 'fastify';
import { and, desc, eq, lt, or } from 'drizzle-orm';
import { createHash, randomInt } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { db } from '../db/client.js';
import { projects, renderJobs, users, userStorageStats } from '../db/schema.js';
import { authenticate, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';
import { deleteUserAccountData } from '../auth/userDeletion.js';
import { sendAdminBackupConfirmationEmail } from '../auth/email.js';
import { rollbackRenderPolicy, updateRenderPolicy, getRenderPolicySnapshot, type RenderPolicyConfig } from '../render/policy.js';
import { extractRenderTechnical } from '../render/jobSummary.js';
import { getStoragePolicySnapshot, rollbackStoragePolicy, updateStoragePolicy, type StoragePolicyConfig } from '../storage/policy.js';
import { getUserStorageUsage, recalculateUserStorageStats } from '../storage/stats.js';
import { createAdminBackupSnapshot, getAdminBackupRootDir } from './backup.js';

interface BanBody {
  durationMinutes?: number;
  permanent?: boolean;
  clear?: boolean;
}

interface UpdateRenderPolicyBody {
  policy?: Partial<RenderPolicyConfig>;
}

interface RollbackRenderPolicyBody {
  historyId?: string;
}

interface UpdateStoragePolicyBody {
  policy?: Partial<StoragePolicyConfig>;
}

interface RollbackStoragePolicyBody {
  historyId?: string;
}

interface AdminRenderListQuery {
  cursor?: string;
  limit?: string;
}

interface AdminBackupCreateBody {
  code?: string;
}

const ADMIN_BACKUP_CODE_TTL_MS = 10 * 60 * 1000;
const ADMIN_BACKUP_REQUEST_COOLDOWN_MS = 60 * 1000;
const ADMIN_BACKUP_MAX_ATTEMPTS = 5;
const ADMIN_BACKUP_ID_RE = /^admin_[0-9TZ-]+_[A-Za-z0-9_-]{8}$/;

let activeBackupPromise: Promise<unknown> | null = null;

function normalizePageLimit(raw: string | undefined, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function parseCursor(raw: string | undefined): { ts: number; id: string } | null {
  if (!raw) return null;
  const separator = raw.indexOf(':');
  if (separator <= 0) return null;
  const ts = Number.parseInt(raw.slice(0, separator), 10);
  const id = raw.slice(separator + 1);
  if (!Number.isFinite(ts) || !id) return null;
  return { ts, id };
}

function encodeCursor(ts: number | null, id: string | null): string | null {
  if (!ts || !id) return null;
  return `${ts}:${id}`;
}

function hashAdminBackupCode(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex');
}

function generateAdminBackupCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export default async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/users', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    const allUsers = db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        emailVerified: users.emailVerified,
        createdAt: users.createdAt,
        banPermanent: users.banPermanent,
        bannedUntil: users.bannedUntil,
        storageUsedBytes: userStorageStats.totalBytes,
        projectMediaBytes: userStorageStats.projectMediaBytes,
        renderOutputsBytes: userStorageStats.renderOutputsBytes,
      })
      .from(users)
      .leftJoin(userStorageStats, eq(userStorageStats.userId, users.id))
      .orderBy(desc(users.createdAt))
      .all();

    const mappedUsers = allUsers.map((user) => ({
      ...user,
      role: user.role === 'admin' ? 'admin' : 'user',
      storageUsedBytes: Math.max(0, user.storageUsedBytes ?? 0),
      projectMediaBytes: Math.max(0, user.projectMediaBytes ?? 0),
      renderOutputsBytes: Math.max(0, user.renderOutputsBytes ?? 0),
    }));
    const totalStorageUsedBytes = mappedUsers.reduce((sum, user) => sum + user.storageUsedBytes, 0);

    return reply.send({
      users: mappedUsers,
      totalStorageUsedBytes,
    });
  });

  app.patch<{ Params: { userId: string }; Body: BanBody }>(
    '/users/:userId/ban',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      const { durationMinutes, permanent, clear } = request.body ?? {};

      const target = db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .get();
      if (!target) return reply.status(404).send({ error: 'User not found' });

      if (target.role === 'admin' && clear !== true) {
        return reply.status(409).send({ error: 'Admin users cannot be banned' });
      }

      if (clear) {
        db.update(users)
          .set({ bannedUntil: null, banPermanent: false })
          .where(eq(users.id, userId))
          .run();
        return reply.send({ ok: true });
      }

      if (permanent) {
        db.update(users)
          .set({ banPermanent: true, bannedUntil: null })
          .where(eq(users.id, userId))
          .run();
        return reply.send({ ok: true });
      }

      if (!Number.isFinite(durationMinutes) || (durationMinutes ?? 0) <= 0) {
        return reply.status(400).send({ error: 'durationMinutes must be a positive number' });
      }

      const bannedUntil = Date.now() + Math.round(durationMinutes! * 60 * 1000);
      db.update(users)
        .set({ banPermanent: false, bannedUntil })
        .where(eq(users.id, userId))
        .run();
      return reply.send({ ok: true });
    },
  );

  app.delete<{ Params: { userId: string } }>(
    '/users/:userId',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      if (userId === request.userId) {
        return reply.status(409).send({ error: 'You cannot delete your own account from admin panel' });
      }

      const target = db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });
      if (target.role === 'admin') return reply.status(409).send({ error: 'Admin users cannot be deleted' });

      deleteUserAccountData(userId);
      return reply.send({ ok: true });
    },
  );

  app.get<{ Querystring: AdminRenderListQuery }>(
    '/renders',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const limit = normalizePageLimit(request.query.limit, 50, 500);
      const cursor = parseCursor(request.query.cursor);
      const where = cursor
        ? or(
          lt(renderJobs.createdAt, cursor.ts),
          and(eq(renderJobs.createdAt, cursor.ts), lt(renderJobs.id, cursor.id)),
        )
        : undefined;

      const baseQuery = db
        .select({
          id: renderJobs.id,
          userId: renderJobs.userId,
          userEmail: users.email,
          projectId: renderJobs.projectId,
          projectName: projects.name,
          status: renderJobs.status,
          progress: renderJobs.progress,
          retryCount: renderJobs.retryCount,
          startedAt: renderJobs.startedAt,
          createdAt: renderJobs.createdAt,
          completedAt: renderJobs.completedAt,
          settings: renderJobs.settings,
        })
        .from(renderJobs)
        .leftJoin(users, eq(renderJobs.userId, users.id))
        .leftJoin(projects, eq(renderJobs.projectId, projects.id))
        .orderBy(desc(renderJobs.createdAt), desc(renderJobs.id));

      const rawJobs = where
        ? baseQuery.where(where).limit(limit + 1).all()
        : baseQuery.limit(limit + 1).all();

      const pageJobs = rawJobs.slice(0, limit);
      const items = pageJobs.map((job) => ({
        id: job.id,
        userId: job.userId,
        userEmail: job.userEmail,
        projectId: job.projectId,
        projectName: job.projectName ?? null,
        technical: extractRenderTechnical(job.settings),
        status: job.status,
        progress: job.progress,
        retryCount: job.retryCount,
        startedAt: job.startedAt,
        createdAt: job.createdAt,
        completedAt: job.completedAt,
        canCancel: job.status === 'queued' || job.status === 'processing',
      }));

      return reply.send({
        items,
        nextCursor: rawJobs.length > limit
          ? encodeCursor(pageJobs[pageJobs.length - 1]?.createdAt ?? null, pageJobs[pageJobs.length - 1]?.id ?? null)
          : null,
      });
    },
  );

  app.delete<{ Params: { jobId: string } }>(
    '/renders/:jobId',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { jobId } = request.params;

      const job = db
        .select({ id: renderJobs.id, status: renderJobs.status })
        .from(renderJobs)
        .where(eq(renderJobs.id, jobId))
        .get();

      if (!job) return reply.status(404).send({ error: 'Render job not found' });
      if (job.status !== 'queued' && job.status !== 'processing') {
        return reply.status(409).send({ error: `Cannot cancel job with status: ${job.status}` });
      }

      db.update(renderJobs)
        .set({ status: 'cancelled', completedAt: Date.now(), errorCode: 'USER_CANCELLED' })
        .where(eq(renderJobs.id, jobId))
        .run();

      return reply.send({ ok: true });
    },
  );

  app.get('/render-policy', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    return reply.send(getRenderPolicySnapshot());
  });

  app.put<{ Body: UpdateRenderPolicyBody }>(
    '/render-policy',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const patch = request.body?.policy;
      if (!patch || typeof patch !== 'object') {
        return reply.status(400).send({ error: 'policy object is required' });
      }
      const updated = updateRenderPolicy(patch, request.userId ?? null);
      return reply.send(updated);
    },
  );

  app.post<{ Body: RollbackRenderPolicyBody }>(
    '/render-policy/rollback',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const historyId = request.body?.historyId;
      if (!historyId || typeof historyId !== 'string') {
        return reply.status(400).send({ error: 'historyId is required' });
      }
      try {
        const rolled = rollbackRenderPolicy(historyId, request.userId ?? null);
        return reply.send(rolled);
      } catch (err) {
        return reply.status(404).send({ error: err instanceof Error ? err.message : 'History entry not found' });
      }
    },
  );

  app.get('/storage-policy', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    return reply.send(getStoragePolicySnapshot());
  });

  app.put<{ Body: UpdateStoragePolicyBody }>(
    '/storage-policy',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const patch = request.body?.policy;
      if (!patch || typeof patch !== 'object') {
        return reply.status(400).send({ error: 'policy object is required' });
      }
      const updated = updateStoragePolicy(patch, request.userId ?? null);
      return reply.send(updated);
    },
  );

  app.post<{ Body: RollbackStoragePolicyBody }>(
    '/storage-policy/rollback',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const historyId = request.body?.historyId;
      if (!historyId || typeof historyId !== 'string') {
        return reply.status(400).send({ error: 'historyId is required' });
      }
      try {
        const rolled = rollbackStoragePolicy(historyId, request.userId ?? null);
        return reply.send(rolled);
      } catch (err) {
        return reply.status(404).send({ error: err instanceof Error ? err.message : 'History entry not found' });
      }
    },
  );

  app.post<{ Params: { userId: string } }>(
    '/users/:userId/storage/recalculate',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.params.userId;
      const target = db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });
      recalculateUserStorageStats(userId);
      return reply.send({ usage: getUserStorageUsage(userId) });
    },
  );

  app.post(
    '/backup/request',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.userId!;
      const admin = db
        .select({
          id: users.id,
          email: users.email,
          emailVerified: users.emailVerified,
          adminBackupCodeRequestedAt: users.adminBackupCodeRequestedAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .get();
      if (!admin) return reply.status(404).send({ error: 'User not found' });
      if (!admin.emailVerified) {
        return reply.status(403).send({ error: 'Admin email must be verified to create backups' });
      }

      const now = Date.now();
      if (
        typeof admin.adminBackupCodeRequestedAt === 'number' &&
        now - admin.adminBackupCodeRequestedAt < ADMIN_BACKUP_REQUEST_COOLDOWN_MS
      ) {
        const retryAfterSec = Math.ceil(
          (ADMIN_BACKUP_REQUEST_COOLDOWN_MS - (now - admin.adminBackupCodeRequestedAt)) / 1000,
        );
        reply.header('Retry-After', String(Math.max(1, retryAfterSec)));
        return reply.status(429).send({ error: 'Backup confirmation already requested recently' });
      }

      const code = generateAdminBackupCode();
      const expiresAt = now + ADMIN_BACKUP_CODE_TTL_MS;
      const codeHash = hashAdminBackupCode(code);

      db.update(users)
        .set({
          adminBackupCodeHash: codeHash,
          adminBackupCodeExpiry: expiresAt,
          adminBackupCodeRequestedAt: now,
          adminBackupCodeAttempts: 0,
        })
        .where(eq(users.id, userId))
        .run();

      try {
        await sendAdminBackupConfirmationEmail(admin.email, code);
      } catch (error) {
        db.update(users)
          .set({
            adminBackupCodeHash: null,
            adminBackupCodeExpiry: null,
            adminBackupCodeRequestedAt: null,
            adminBackupCodeAttempts: 0,
          })
          .where(eq(users.id, userId))
          .run();
        request.log.error({ err: error, userId, email: admin.email }, 'Failed to send admin backup confirmation');
        return reply.status(502).send({ error: 'Failed to send backup confirmation email' });
      }

      return reply.send({ ok: true, expiresAt });
    },
  );

  app.post<{ Body: AdminBackupCreateBody }>(
    '/backup/create',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.userId!;
      const code = request.body?.code?.trim();

      if (!code || !/^\d{6}$/.test(code)) {
        return reply.status(400).send({ error: 'Valid 6-digit code is required' });
      }

      const admin = db
        .select({
          id: users.id,
          emailVerified: users.emailVerified,
          adminBackupCodeHash: users.adminBackupCodeHash,
          adminBackupCodeExpiry: users.adminBackupCodeExpiry,
          adminBackupCodeAttempts: users.adminBackupCodeAttempts,
        })
        .from(users)
        .where(eq(users.id, userId))
        .get();
      if (!admin) return reply.status(404).send({ error: 'User not found' });
      if (!admin.emailVerified) {
        return reply.status(403).send({ error: 'Admin email must be verified to create backups' });
      }

      const now = Date.now();
      if (!admin.adminBackupCodeHash || !admin.adminBackupCodeExpiry) {
        return reply.status(400).send({ error: 'Backup confirmation is required. Request a new code.' });
      }
      if (now > admin.adminBackupCodeExpiry) {
        db.update(users)
          .set({
            adminBackupCodeHash: null,
            adminBackupCodeExpiry: null,
            adminBackupCodeRequestedAt: null,
            adminBackupCodeAttempts: 0,
          })
          .where(eq(users.id, userId))
          .run();
        return reply.status(400).send({ error: 'Backup confirmation code expired. Request a new code.' });
      }
      if ((admin.adminBackupCodeAttempts ?? 0) >= ADMIN_BACKUP_MAX_ATTEMPTS) {
        return reply.status(429).send({ error: 'Too many invalid attempts. Request a new backup code.' });
      }

      const expectedHash = admin.adminBackupCodeHash;
      const actualHash = hashAdminBackupCode(code);
      if (expectedHash !== actualHash) {
        db.update(users)
          .set({
            adminBackupCodeAttempts: (admin.adminBackupCodeAttempts ?? 0) + 1,
          })
          .where(eq(users.id, userId))
          .run();
        return reply.status(401).send({ error: 'Invalid backup confirmation code' });
      }

      if (activeBackupPromise) {
        return reply.status(409).send({ error: 'Another backup is already running' });
      }

      db.update(users)
        .set({
          adminBackupCodeHash: null,
          adminBackupCodeExpiry: null,
          adminBackupCodeRequestedAt: null,
          adminBackupCodeAttempts: 0,
        })
        .where(eq(users.id, userId))
        .run();

      const backupPromise = createAdminBackupSnapshot(userId);
      activeBackupPromise = backupPromise;
      try {
        const result = await backupPromise;
        return reply.send({ ok: true, backup: result });
      } catch (error) {
        request.log.error({ err: error, userId }, 'Admin backup creation failed');
        return reply.status(500).send({ error: 'Failed to create backup snapshot' });
      } finally {
        if (activeBackupPromise === backupPromise) {
          activeBackupPromise = null;
        }
      }
    },
  );

  app.get<{ Params: { backupId: string } }>(
    '/backup/:backupId/download',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { backupId } = request.params;
      if (!ADMIN_BACKUP_ID_RE.test(backupId)) {
        return reply.status(400).send({ error: 'Invalid backup id' });
      }

      const backupRoot = path.resolve(getAdminBackupRootDir());
      const backupDir = path.resolve(path.join(backupRoot, backupId));
      const relative = path.relative(backupRoot, backupDir);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        return reply.status(400).send({ error: 'Invalid backup path' });
      }

      const backupStat = await stat(backupDir).catch(() => null);
      if (!backupStat || !backupStat.isDirectory()) {
        return reply.status(404).send({ error: 'Backup not found' });
      }

      const tar = spawn('tar', ['-czf', '-', '-C', backupRoot, backupId], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stderr = '';
      tar.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      tar.on('error', (err) => {
        request.log.error({ err, backupId }, 'Failed to spawn tar for backup download');
      });
      tar.on('close', (code) => {
        if (code !== 0) {
          request.log.error({ backupId, code, stderr }, 'tar process failed for backup download');
        }
      });
      request.raw.on('close', () => {
        if (!tar.killed) tar.kill('SIGTERM');
      });

      reply.header('Content-Type', 'application/gzip');
      reply.header('Content-Disposition', `attachment; filename="${backupId}.tar.gz"`);
      return reply.send(tar.stdout);
    },
  );
}
