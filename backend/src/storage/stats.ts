import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { and, eq, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects, renderJobs, userAudioAssets, userStorageStats, users } from '../db/schema.js';
import { config } from '../config.js';
import { getStoragePolicySnapshot } from './policy.js';

const RENDER_AUDIO_BITRATE_BPS = 192_000;

export interface StorageQuotaCheck {
  ok: boolean;
  maxStorageBytesPerUser: number;
  usedBytes: number;
  usedBytesWithReservations: number;
  reservedRenderBytes: number;
  requestedBytes: number;
  availableBytes: number;
}

export interface UserStorageUsage {
  userId: string;
  projectMediaBytes: number;
  renderOutputsBytes: number;
  totalBytes: number;
  maxStorageBytesPerUser: number;
  warnAtPercent: number;
  usagePercent: number;
  reservedRenderBytes: number;
  availableBytes: number;
  nearLimit: boolean;
  exceeded: boolean;
}

function toSafeNonNegativeInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  return Math.floor(value);
}

function fileSizeBytes(filePath: string | null | undefined): number {
  if (!filePath) return 0;
  if (!existsSync(filePath)) return 0;
  try {
    const st = statSync(filePath);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

function directoryFilesBytes(dirPath: string): number {
  if (!existsSync(dirPath)) return 0;
  let total = 0;
  try {
    for (const name of readdirSync(dirPath)) {
      const fullPath = join(dirPath, name);
      try {
        const st = statSync(fullPath);
        if (st.isFile()) total += st.size;
      } catch {
        // Ignore races with concurrent deletes.
      }
    }
  } catch {
    return total;
  }
  return total;
}

function ensureUserStatsRow(userId: string): void {
  const now = Date.now();
  db.insert(userStorageStats)
    .values({
      userId,
      projectMediaBytes: 0,
      renderOutputsBytes: 0,
      totalBytes: 0,
      updatedAt: now,
      recalculatedAt: now,
    })
    .onConflictDoNothing()
    .run();
}

function getReservedRenderBytes(userId: string): number {
  const row = db
    .select({ sum: sql<number>`coalesce(sum(${renderJobs.estimatedOutputBytes}), 0)` })
    .from(renderJobs)
    .where(
      and(
        eq(renderJobs.userId, userId),
        or(eq(renderJobs.status, 'queued'), eq(renderJobs.status, 'processing')),
      ),
    )
    .get();
  return toSafeNonNegativeInt(row?.sum ?? 0);
}

export function estimateRenderOutputBytes(durationSec: number, videoBitrate: number): number {
  const safeDuration = Math.max(0, durationSec);
  const safeVideoBitrate = Math.max(1, Math.floor(videoBitrate));
  const bits = safeDuration * (safeVideoBitrate + RENDER_AUDIO_BITRATE_BPS);
  // Keep a conservative headroom for container metadata and VBR fluctuations.
  const bytes = bits / 8;
  return toSafeNonNegativeInt(bytes * 1.2 + 2 * 1024 * 1024);
}

export function getFileSizeBytes(filePath: string | null | undefined): number {
  return fileSizeBytes(filePath);
}

export function recalculateUserStorageStats(userId: string): { projectMediaBytes: number; renderOutputsBytes: number; totalBytes: number } {
  let projectMediaBytes = 0;
  const userProjects = db
    .select({
      id: projects.id,
      audioAssetId: projects.audioAssetId,
      thumbnailPath: projects.thumbnailPath,
    })
    .from(projects)
    .where(eq(projects.userId, userId))
    .all();

  const countedAudioAssetPaths = new Set<string>();

  for (const project of userProjects) {
    if (project.audioAssetId) {
      const asset = db
        .select({ filePath: userAudioAssets.filePath })
        .from(userAudioAssets)
        .where(eq(userAudioAssets.id, project.audioAssetId))
        .get();
      const fp = asset?.filePath;
      if (fp && !countedAudioAssetPaths.has(fp)) {
        countedAudioAssetPaths.add(fp);
        projectMediaBytes += fileSizeBytes(fp);
      }
    }
    projectMediaBytes += fileSizeBytes(project.thumbnailPath);
    projectMediaBytes += directoryFilesBytes(join(config.uploadsDir, userId, project.id, 'images'));
  }

  let renderOutputsBytes = 0;
  const userRenderJobs = db
    .select({
      outputPath: renderJobs.outputPath,
      thumbnailPath: renderJobs.thumbnailPath,
    })
    .from(renderJobs)
    .where(eq(renderJobs.userId, userId))
    .all();

  for (const job of userRenderJobs) {
    renderOutputsBytes += fileSizeBytes(job.outputPath);
    renderOutputsBytes += fileSizeBytes(job.thumbnailPath);
  }

  const totalBytes = projectMediaBytes + renderOutputsBytes;
  const now = Date.now();
  ensureUserStatsRow(userId);
  db.update(userStorageStats)
    .set({
      projectMediaBytes,
      renderOutputsBytes,
      totalBytes,
      updatedAt: now,
      recalculatedAt: now,
    })
    .where(eq(userStorageStats.userId, userId))
    .run();

  return { projectMediaBytes, renderOutputsBytes, totalBytes };
}

export function recalculateAllUsersStorageStats(): void {
  const allUsers = db.select({ id: users.id }).from(users).all();
  for (const user of allUsers) {
    recalculateUserStorageStats(user.id);
  }
}

function readUserTotals(userId: string): { projectMediaBytes: number; renderOutputsBytes: number; totalBytes: number } {
  const existing = db
    .select({
      projectMediaBytes: userStorageStats.projectMediaBytes,
      renderOutputsBytes: userStorageStats.renderOutputsBytes,
      totalBytes: userStorageStats.totalBytes,
    })
    .from(userStorageStats)
    .where(eq(userStorageStats.userId, userId))
    .get();
  if (existing) return existing;

  return recalculateUserStorageStats(userId);
}

export function applyStorageDelta(
  userId: string,
  delta: { projectMediaBytes?: number; renderOutputsBytes?: number },
): { projectMediaBytes: number; renderOutputsBytes: number; totalBytes: number } {
  const projectDelta = Math.round(delta.projectMediaBytes ?? 0);
  const renderDelta = Math.round(delta.renderOutputsBytes ?? 0);
  if (projectDelta === 0 && renderDelta === 0) {
    return readUserTotals(userId);
  }

  ensureUserStatsRow(userId);
  const row = readUserTotals(userId);
  const nextProjectMediaBytes = Math.max(0, row.projectMediaBytes + projectDelta);
  const nextRenderOutputsBytes = Math.max(0, row.renderOutputsBytes + renderDelta);
  const totalBytes = nextProjectMediaBytes + nextRenderOutputsBytes;
  const now = Date.now();

  db.update(userStorageStats)
    .set({
      projectMediaBytes: nextProjectMediaBytes,
      renderOutputsBytes: nextRenderOutputsBytes,
      totalBytes,
      updatedAt: now,
    })
    .where(eq(userStorageStats.userId, userId))
    .run();

  return {
    projectMediaBytes: nextProjectMediaBytes,
    renderOutputsBytes: nextRenderOutputsBytes,
    totalBytes,
  };
}

export function getUserStorageUsage(userId: string): UserStorageUsage {
  const snapshot = getStoragePolicySnapshot();
  const policy = snapshot.effective;
  const row = readUserTotals(userId);
  const reservedRenderBytes = getReservedRenderBytes(userId);
  const usagePercent = policy.maxStorageBytesPerUser > 0
    ? Math.min(100, Math.round((row.totalBytes / policy.maxStorageBytesPerUser) * 100))
    : 0;
  const usedBytesWithReservations = row.totalBytes + reservedRenderBytes;
  const availableBytes = Math.max(0, policy.maxStorageBytesPerUser - usedBytesWithReservations);

  return {
    userId,
    projectMediaBytes: row.projectMediaBytes,
    renderOutputsBytes: row.renderOutputsBytes,
    totalBytes: row.totalBytes,
    maxStorageBytesPerUser: policy.maxStorageBytesPerUser,
    warnAtPercent: policy.warnAtPercent,
    usagePercent,
    reservedRenderBytes,
    availableBytes,
    nearLimit: usagePercent >= policy.warnAtPercent,
    exceeded: row.totalBytes >= policy.maxStorageBytesPerUser,
  };
}

export function checkStorageQuota(userId: string, requestedBytes: number): StorageQuotaCheck {
  const usage = getUserStorageUsage(userId);
  const requested = Math.max(0, Math.round(requestedBytes));
  const usedBytesWithReservations = usage.totalBytes + usage.reservedRenderBytes;
  const available = Math.max(0, usage.maxStorageBytesPerUser - usedBytesWithReservations);
  const ok = requested <= available;

  return {
    ok,
    maxStorageBytesPerUser: usage.maxStorageBytesPerUser,
    usedBytes: usage.totalBytes,
    usedBytesWithReservations,
    reservedRenderBytes: usage.reservedRenderBytes,
    requestedBytes: requested,
    availableBytes: available,
  };
}

