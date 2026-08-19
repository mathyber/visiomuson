import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects, userAudioAssets, userFonts, userStorageStats, users } from '../db/schema.js';
import { config } from '../config.js';
import { getStoragePolicySnapshot } from './policy.js';

export interface StorageQuotaCheck {
  ok: boolean;
  maxStorageBytesPerUser: number;
  usedBytes: number;
  requestedBytes: number;
  availableBytes: number;
}

export interface UserStorageUsage {
  userId: string;
  projectMediaBytes: number;
  fontBytes: number;
  totalBytes: number;
  maxStorageBytesPerUser: number;
  warnAtPercent: number;
  usagePercent: number;
  availableBytes: number;
  nearLimit: boolean;
  exceeded: boolean;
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
      fontBytes: 0,
      totalBytes: 0,
      updatedAt: now,
      recalculatedAt: now,
    })
    .onConflictDoNothing()
    .run();
}

function fontBytesForUser(userId: string): number {
  const rows = db
    .select({ filePath: userFonts.filePath })
    .from(userFonts)
    .where(eq(userFonts.userId, userId))
    .all();
  let total = 0;
  for (const row of rows) total += fileSizeBytes(row.filePath);
  return total;
}

export function getFileSizeBytes(filePath: string | null | undefined): number {
  return fileSizeBytes(filePath);
}

export function recalculateUserStorageStats(userId: string): { projectMediaBytes: number; totalBytes: number } {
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

  const fontBytes = fontBytesForUser(userId);
  const totalBytes = projectMediaBytes + fontBytes;
  const now = Date.now();
  ensureUserStatsRow(userId);
  db.update(userStorageStats)
    .set({
      projectMediaBytes,
      fontBytes,
      totalBytes,
      updatedAt: now,
      recalculatedAt: now,
    })
    .where(eq(userStorageStats.userId, userId))
    .run();

  return { projectMediaBytes, totalBytes };
}

export function recalculateAllUsersStorageStats(): void {
  const allUsers = db.select({ id: users.id }).from(users).all();
  for (const user of allUsers) {
    recalculateUserStorageStats(user.id);
  }
}

function readUserTotals(userId: string): { projectMediaBytes: number; fontBytes: number; totalBytes: number } {
  const existing = db
    .select({
      projectMediaBytes: userStorageStats.projectMediaBytes,
      fontBytes: userStorageStats.fontBytes,
      totalBytes: userStorageStats.totalBytes,
    })
    .from(userStorageStats)
    .where(eq(userStorageStats.userId, userId))
    .get();
  if (existing) return existing;

  const recalculated = recalculateUserStorageStats(userId);
  return { ...recalculated, fontBytes: fontBytesForUser(userId) };
}

export function applyStorageDelta(
  userId: string,
  delta: { projectMediaBytes?: number },
): { projectMediaBytes: number; totalBytes: number } {
  const projectDelta = Math.round(delta.projectMediaBytes ?? 0);
  if (projectDelta === 0) {
    return readUserTotals(userId);
  }

  ensureUserStatsRow(userId);
  const row = readUserTotals(userId);
  const nextProjectMediaBytes = Math.max(0, row.projectMediaBytes + projectDelta);
  const totalBytes = nextProjectMediaBytes + row.fontBytes;
  const now = Date.now();

  db.update(userStorageStats)
    .set({
      projectMediaBytes: nextProjectMediaBytes,
      totalBytes,
      updatedAt: now,
    })
    .where(eq(userStorageStats.userId, userId))
    .run();

  return {
    projectMediaBytes: nextProjectMediaBytes,
    totalBytes,
  };
}

export function getUserStorageUsage(userId: string): UserStorageUsage {
  const snapshot = getStoragePolicySnapshot();
  const policy = snapshot.effective;
  const row = readUserTotals(userId);
  const usagePercent = policy.maxStorageBytesPerUser > 0
    ? Math.min(100, Math.round((row.totalBytes / policy.maxStorageBytesPerUser) * 100))
    : 0;
  const availableBytes = Math.max(0, policy.maxStorageBytesPerUser - row.totalBytes);

  return {
    userId,
    projectMediaBytes: row.projectMediaBytes,
    fontBytes: row.fontBytes,
    totalBytes: row.totalBytes,
    maxStorageBytesPerUser: policy.maxStorageBytesPerUser,
    warnAtPercent: policy.warnAtPercent,
    usagePercent,
    availableBytes,
    nearLimit: usagePercent >= policy.warnAtPercent,
    // usagePercent is already rounded/clamped to 100 — treat that as "full" for messaging
    // purposes rather than requiring totalBytes to literally reach/exceed the byte cap (a user
    // sitting at 99.6% rounds to 100% and reads as full, even if a few KB are technically free).
    exceeded: usagePercent >= 100,
  };
}

export function checkStorageQuota(userId: string, requestedBytes: number): StorageQuotaCheck {
  const usage = getUserStorageUsage(userId);
  const requested = Math.max(0, Math.round(requestedBytes));
  const available = Math.max(0, usage.maxStorageBytesPerUser - usage.totalBytes);
  const ok = requested <= available;

  return {
    ok,
    maxStorageBytesPerUser: usage.maxStorageBytesPerUser,
    usedBytes: usage.totalBytes,
    requestedBytes: requested,
    availableBytes: available,
  };
}
