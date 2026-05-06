import { existsSync, rmSync } from 'fs';
import { join } from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects, userStorageStats, users } from '../db/schema.js';
import { config } from '../config.js';

export function deleteUserAccountData(userId: string): void {
  const userUploadsDir = join(config.uploadsDir, userId);
  if (existsSync(userUploadsDir)) {
    try { rmSync(userUploadsDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  db.delete(projects).where(eq(projects.userId, userId)).run();
  db.delete(userStorageStats).where(eq(userStorageStats.userId, userId)).run();
  db.delete(users).where(eq(users.id, userId)).run();
}
