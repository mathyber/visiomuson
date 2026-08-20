import { existsSync, rmSync } from 'fs';
import { join } from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  adminFonts,
  aiEffectGenerations,
  aiEffectsSettings,
  announcementDismissals,
  announcements,
  clientErrors,
  crossingPresets,
  globalAiEffects,
  layerTemplates,
  projects,
  savedAiEffects,
  userAiCredits,
  userAudioAssets,
  userFonts,
  userStorageStats,
  users,
} from '../db/schema.js';
import { config } from '../config.js';

/**
 * Every other table with a foreign key to users.id (schema.ts) must be handled here before the
 * users row itself is deleted, or the delete throws a FK constraint violation (foreign_keys = ON,
 * db/client.ts) partway through — after projects/userStorageStats are already gone, leaving a
 * half-deleted account behind. Personal content (this user's own rows) is deleted outright; shared
 * content this user merely authored (admin-curated templates/presets/fonts, published global AI
 * effects, diagnostic error reports) survives with its author reference cleared instead, the same
 * treatment an anonymous contributor would get.
 */
export function deleteUserAccountData(userId: string): void {
  const userUploadsDir = join(config.uploadsDir, userId);
  if (existsSync(userUploadsDir)) {
    try { rmSync(userUploadsDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  db.transaction((tx) => {
    tx.delete(projects).where(eq(projects.userId, userId)).run();
    tx.delete(userStorageStats).where(eq(userStorageStats.userId, userId)).run();
    tx.delete(userAudioAssets).where(eq(userAudioAssets.userId, userId)).run();
    tx.delete(userFonts).where(eq(userFonts.userId, userId)).run();
    tx.delete(savedAiEffects).where(eq(savedAiEffects.userId, userId)).run();
    tx.delete(userAiCredits).where(eq(userAiCredits.userId, userId)).run();
    tx.delete(aiEffectGenerations).where(eq(aiEffectGenerations.userId, userId)).run();
    tx.delete(announcementDismissals).where(eq(announcementDismissals.userId, userId)).run();

    tx.update(clientErrors).set({ userId: null }).where(eq(clientErrors.userId, userId)).run();
    tx.update(globalAiEffects).set({ createdByUserId: null }).where(eq(globalAiEffects.createdByUserId, userId)).run();
    tx.update(layerTemplates).set({ createdByUserId: null }).where(eq(layerTemplates.createdByUserId, userId)).run();
    tx.update(crossingPresets).set({ createdByUserId: null }).where(eq(crossingPresets.createdByUserId, userId)).run();
    tx.update(announcements).set({ createdByUserId: null }).where(eq(announcements.createdByUserId, userId)).run();
    tx.update(adminFonts).set({ uploadedByUserId: null }).where(eq(adminFonts.uploadedByUserId, userId)).run();
    tx.update(aiEffectsSettings).set({ updatedByUserId: null }).where(eq(aiEffectsSettings.updatedByUserId, userId)).run();

    tx.delete(users).where(eq(users.id, userId)).run();
  });
}
