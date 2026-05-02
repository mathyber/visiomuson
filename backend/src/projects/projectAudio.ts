import { eq, and, sql } from 'drizzle-orm';
import { existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { db } from '../db/client.js';
import { projects, userAudioAssets } from '../db/schema.js';
import { config } from '../config.js';

export function userAudioUploadDir(userId: string): string {
  return join(config.uploadsDir, userId, 'audio');
}

/** Number of projects referencing this audio asset (same user may have multiple). */
export function countProjectsUsingAsset(assetId: string): number {
  const row = db
    .select({ c: sql<number>`count(*)` })
    .from(projects)
    .where(eq(projects.audioAssetId, assetId))
    .get();
  return Math.max(0, Math.floor(Number(row?.c ?? 0)));
}

/** After removing a project's reference, delete the asset row and file if nothing else references it. */
export function tryDeleteAudioAssetIfOrphaned(assetId: string | null | undefined, ownerUserId: string): void {
  if (!assetId) return;
  if (countProjectsUsingAsset(assetId) > 0) return;
  const asset = db
    .select()
    .from(userAudioAssets)
    .where(and(eq(userAudioAssets.id, assetId), eq(userAudioAssets.userId, ownerUserId)))
    .get();
  if (!asset) return;
  if (existsSync(asset.filePath)) {
    try {
      rmSync(asset.filePath, { force: true });
    } catch {
      /* ignore */
    }
  }
  db.delete(userAudioAssets).where(eq(userAudioAssets.id, assetId)).run();
}

export function resolveProjectAudioDiskPath(project: { audioAssetId: string | null }): string | null {
  if (!project.audioAssetId) return null;
  const asset = db.select().from(userAudioAssets).where(eq(userAudioAssets.id, project.audioAssetId)).get();
  if (asset?.filePath && existsSync(asset.filePath)) return asset.filePath;
  return null;
}

export function ensureUserAudioDir(userId: string): void {
  mkdirSync(userAudioUploadDir(userId), { recursive: true });
}
