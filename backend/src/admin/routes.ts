import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { createHash, randomInt } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { db } from '../db/client.js';
import { users, userStorageStats, userAiCredits } from '../db/schema.js';
import { authenticate, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';
import { deleteUserAccountData } from '../auth/userDeletion.js';
import { sendAdminBackupConfirmationEmail } from '../auth/email.js';
import { getStoragePolicySnapshot, rollbackStoragePolicy, updateStoragePolicy, type StoragePolicyConfig } from '../storage/policy.js';
import { getUserStorageUsage, recalculateAllUsersStorageStats, recalculateUserStorageStats } from '../storage/stats.js';
import { createAdminBackupSnapshot, getAdminBackupRootDir } from './backup.js';
import { cleanupUploadOrphans, scanUploadOrphans } from './uploadsOrphans.js';
import { deleteClientError, listClientErrors, setClientErrorResolved } from '../clientErrors/store.js';
import { getAiEffectsSettingsSummary, updateAiEffectsSettings } from '../aiEffects/settings.js';
import { getModelById } from '../aiEffects/modelCatalog.js';
import { deleteGeneration, listGenerations } from '../aiEffects/generationLog.js';
import { adjustBonusCredits } from '../aiEffects/credits.js';

interface BanBody {
  durationMinutes?: number;
  permanent?: boolean;
  clear?: boolean;
}

interface UpdateStoragePolicyBody {
  policy?: Partial<StoragePolicyConfig>;
}

interface RollbackStoragePolicyBody {
  historyId?: string;
}

interface AdminBackupCreateBody {
  code?: string;
}

interface AdminUploadOrphansCleanupBody {
  limit?: number;
}

interface ResolveClientErrorBody {
  resolved?: boolean;
}

interface BatchPipelineAccessBody {
  enabled?: boolean;
}

interface AiEffectsAccessBody {
  enabled?: boolean;
}

interface AiCreditsGrantBody {
  /** Non-zero integer; positive grants, negative revokes. Result is clamped at 0 — see
   * aiEffects/credits.ts's adjustBonusCredits(). */
  amount?: number;
}

interface AiEffectsSettingsBody {
  /** undefined = leave unchanged, null = clear (falls back to OPENAI_API_KEY env), string = set. */
  apiKey?: string | null;
  /** undefined = leave unchanged, null = clear (param omitted from requests), string = set. */
  reasoningEffort?: string | null;
  /** undefined = leave unchanged, null = clear (falls back to the DEFAULT_* constant), number = set. */
  dailyCreditGrant?: number | null;
  creditValueUsd?: number | null;
  /** undefined = leave unchanged, null = clear, string = set. No env fallback. */
  anthropicApiKey?: string | null;
  /** undefined = leave unchanged, null = clear, string = set. No env fallback. */
  deepseekApiKey?: string | null;
  /** undefined = leave unchanged, null = clear, string = set. No env fallback. */
  grokApiKey?: string | null;
  /** undefined = leave unchanged, null = clear, string = set — must be an existing
   * aiModelCatalog row id (aiEffects/modelCatalog.ts's getModelById). */
  effectModelId?: string | null;
}

const ADMIN_BACKUP_CODE_TTL_MS = 10 * 60 * 1000;
const ADMIN_BACKUP_REQUEST_COOLDOWN_MS = 60 * 1000;
const ADMIN_BACKUP_MAX_ATTEMPTS = 5;
const ADMIN_BACKUP_ID_RE = /^admin_[0-9TZ-]+_[A-Za-z0-9_-]{8}$/;

let activeBackupPromise: Promise<unknown> | null = null;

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
        batchPipelineEnabled: users.batchPipelineEnabled,
        aiEffectsEnabled: users.aiEffectsEnabled,
        storageUsedBytes: userStorageStats.totalBytes,
        projectMediaBytes: userStorageStats.projectMediaBytes,
        bonusAiCreditsBalance: userAiCredits.bonusBalance,
      })
      .from(users)
      .leftJoin(userStorageStats, eq(userStorageStats.userId, users.id))
      .leftJoin(userAiCredits, eq(userAiCredits.userId, users.id))
      .orderBy(desc(users.createdAt))
      .all();

    const mappedUsers = allUsers.map((user) => ({
      ...user,
      role: user.role === 'admin' ? 'admin' : 'user',
      storageUsedBytes: Math.max(0, user.storageUsedBytes ?? 0),
      projectMediaBytes: Math.max(0, user.projectMediaBytes ?? 0),
      bonusAiCreditsBalance: user.bonusAiCreditsBalance ?? 0,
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

  app.patch<{ Params: { userId: string }; Body: BatchPipelineAccessBody }>(
    '/users/:userId/batch-pipeline-access',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      const { enabled } = request.body ?? {};
      if (typeof enabled !== 'boolean') {
        return reply.status(400).send({ error: 'enabled (boolean) is required' });
      }

      const target = db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });

      db.update(users).set({ batchPipelineEnabled: enabled }).where(eq(users.id, userId)).run();
      return reply.send({ ok: true });
    },
  );

  app.patch<{ Params: { userId: string }; Body: AiEffectsAccessBody }>(
    '/users/:userId/ai-effects-access',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      const { enabled } = request.body ?? {};
      if (typeof enabled !== 'boolean') {
        return reply.status(400).send({ error: 'enabled (boolean) is required' });
      }

      const target = db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });

      db.update(users).set({ aiEffectsEnabled: enabled }).where(eq(users.id, userId)).run();
      return reply.send({ ok: true });
    },
  );

  // Grants (positive amount) or revokes (negative amount) non-expiring AI-effect bonus credits for
  // one user — the scaffold for a future paid top-up flow, see aiEffects/credits.ts. Separate from
  // the daily allowance set globally via /ai-effects-settings below.
  app.post<{ Params: { userId: string }; Body: AiCreditsGrantBody }>(
    '/users/:userId/ai-credits/grant',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      const amount = request.body?.amount;
      if (!Number.isInteger(amount) || amount === 0) {
        return reply.status(400).send({ error: 'amount must be a non-zero integer' });
      }

      const target = db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });

      const status = adjustBonusCredits(userId, amount!);
      return reply.send({ ok: true, bonusBalance: status.bonusBalance });
    },
  );

  app.get('/ai-effects-settings', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    return reply.send(getAiEffectsSettingsSummary());
  });

  app.put<{ Body: AiEffectsSettingsBody }>(
    '/ai-effects-settings',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const { apiKey, reasoningEffort, dailyCreditGrant, creditValueUsd, anthropicApiKey, deepseekApiKey, grokApiKey, effectModelId } = request.body ?? {};
      if (apiKey !== undefined && apiKey !== null && typeof apiKey !== 'string') {
        return reply.status(400).send({ error: 'apiKey must be a string or null' });
      }
      if (reasoningEffort !== undefined && reasoningEffort !== null && typeof reasoningEffort !== 'string') {
        return reply.status(400).send({ error: 'reasoningEffort must be a string or null' });
      }
      if (
        dailyCreditGrant !== undefined && dailyCreditGrant !== null
        && (!Number.isInteger(dailyCreditGrant) || dailyCreditGrant < 0)
      ) {
        return reply.status(400).send({ error: 'dailyCreditGrant must be a non-negative integer or null' });
      }
      if (
        creditValueUsd !== undefined && creditValueUsd !== null
        && (typeof creditValueUsd !== 'number' || !Number.isFinite(creditValueUsd) || creditValueUsd < 0)
      ) {
        return reply.status(400).send({ error: 'creditValueUsd must be a non-negative number or null' });
      }
      if (anthropicApiKey !== undefined && anthropicApiKey !== null && typeof anthropicApiKey !== 'string') {
        return reply.status(400).send({ error: 'anthropicApiKey must be a string or null' });
      }
      if (deepseekApiKey !== undefined && deepseekApiKey !== null && typeof deepseekApiKey !== 'string') {
        return reply.status(400).send({ error: 'deepseekApiKey must be a string or null' });
      }
      if (grokApiKey !== undefined && grokApiKey !== null && typeof grokApiKey !== 'string') {
        return reply.status(400).send({ error: 'grokApiKey must be a string or null' });
      }
      if (
        effectModelId !== undefined && effectModelId !== null
        && (typeof effectModelId !== 'string' || !getModelById(effectModelId))
      ) {
        return reply.status(400).send({ error: 'effectModelId must be a known catalog id' });
      }
      const patch = {
        ...(apiKey !== undefined ? { apiKey: apiKey === null ? null : apiKey.trim() || null } : {}),
        ...(reasoningEffort !== undefined ? { reasoningEffort: reasoningEffort === null ? null : reasoningEffort.trim() || null } : {}),
        ...(dailyCreditGrant !== undefined ? { dailyCreditGrant } : {}),
        ...(creditValueUsd !== undefined ? { creditValueUsd } : {}),
        ...(anthropicApiKey !== undefined ? { anthropicApiKey: anthropicApiKey === null ? null : anthropicApiKey.trim() || null } : {}),
        ...(deepseekApiKey !== undefined ? { deepseekApiKey: deepseekApiKey === null ? null : deepseekApiKey.trim() || null } : {}),
        ...(grokApiKey !== undefined ? { grokApiKey: grokApiKey === null ? null : grokApiKey.trim() || null } : {}),
        ...(effectModelId !== undefined ? { effectModelId } : {}),
      };
      const summary = updateAiEffectsSettings(patch, request.userId!);
      return reply.send(summary);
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

  app.get<{ Querystring: { limit?: string } }>(
    '/uploads/orphans',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const parsedLimit = Number.parseInt(String(request.query?.limit ?? ''), 10);
      const result = scanUploadOrphans(Number.isFinite(parsedLimit) ? parsedLimit : undefined);
      return reply.send({ result });
    },
  );

  app.post<{ Body: AdminUploadOrphansCleanupBody }>(
    '/uploads/orphans/cleanup',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const rawLimit = request.body?.limit;
      const limit = typeof rawLimit === 'number' ? rawLimit : undefined;
      const result = cleanupUploadOrphans({ limit: limit ?? 200 });
      recalculateAllUsersStorageStats();
      return reply.send({ ok: true, result });
    },
  );

  app.get('/client-errors', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    return reply.send({ errors: listClientErrors() });
  });

  app.patch<{ Params: { id: string }; Body: ResolveClientErrorBody }>(
    '/client-errors/:id/resolve',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const resolved = request.body?.resolved !== false;
      const updated = setClientErrorResolved(request.params.id, resolved);
      if (!updated) return reply.status(404).send({ error: 'Error report not found' });
      return reply.send({ ok: true });
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/client-errors/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const deleted = deleteClientError(request.params.id);
      if (!deleted) return reply.status(404).send({ error: 'Error report not found' });
      return reply.send({ ok: true });
    },
  );

  app.get('/ai-effect-generations', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    return reply.send({ items: listGenerations() });
  });

  app.delete<{ Params: { id: string } }>(
    '/ai-effect-generations/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const deleted = deleteGeneration(request.params.id);
      if (!deleted) return reply.status(404).send({ error: 'Generation record not found' });
      return reply.send({ ok: true });
    },
  );
}
