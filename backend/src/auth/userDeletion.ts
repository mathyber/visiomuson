import { existsSync, rmSync } from 'fs';
import { join } from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projects, renderJobs, userStorageStats, users } from '../db/schema.js';
import { config } from '../config.js';

export function deleteUserAccountData(userId: string): void {
  const jobs = db.select().from(renderJobs).where(eq(renderJobs.userId, userId)).all();
  for (const job of jobs) {
    const jobDir = join(config.outputsDir, job.id);
    if (existsSync(jobDir)) {
      try { rmSync(jobDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  const userUploadsDir = join(config.uploadsDir, userId);
  if (existsSync(userUploadsDir)) {
    try { rmSync(userUploadsDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  db.delete(renderJobs).where(eq(renderJobs.userId, userId)).run();
  db.delete(projects).where(eq(projects.userId, userId)).run();
  db.delete(userStorageStats).where(eq(userStorageStats.userId, userId)).run();
  db.delete(users).where(eq(users.id, userId)).run();
}
