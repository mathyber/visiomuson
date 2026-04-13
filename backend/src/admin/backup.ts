import { cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import { config } from '../config.js';

export interface AdminBackupResult {
  backupId: string;
  createdAt: number;
  backupDir: string;
  dbBytes: number;
  uploadsBytes: number;
  filesCount: number;
  totalBytes: number;
}

export function getAdminBackupRootDir(): string {
  const configured = process.env.ADMIN_BACKUP_DIR?.trim();
  if (configured) return configured;
  return path.join(path.dirname(config.dbPath), 'backups');
}

function backupTimestamp(now: Date): string {
  return now.toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

async function dirStats(dir: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await dirStats(fullPath);
      bytes += nested.bytes;
      files += nested.files;
      continue;
    }
    if (entry.isFile()) {
      const info = await stat(fullPath);
      bytes += info.size;
      files += 1;
    }
  }
  return { bytes, files };
}

async function createConsistentSqliteBackup(destinationPath: string): Promise<void> {
  const sqlite = new Database(config.dbPath, {
    readonly: true,
    fileMustExist: true,
  });

  try {
    await sqlite.backup(destinationPath);
  } finally {
    sqlite.close();
  }
}

export async function createAdminBackupSnapshot(initiatedByUserId: string): Promise<AdminBackupResult> {
  const now = new Date();
  const createdAt = now.getTime();
  const backupRoot = getAdminBackupRootDir();
  const backupId = `admin_${backupTimestamp(now)}_${nanoid(8)}`;
  const tempDir = path.join(backupRoot, `.tmp_${backupId}`);
  const finalDir = path.join(backupRoot, backupId);
  const dbBackupPath = path.join(tempDir, 'db.sqlite');
  const uploadsTargetDir = path.join(tempDir, 'uploads');

  await mkdir(backupRoot, { recursive: true });
  await mkdir(tempDir, { recursive: true });

  try {
    await createConsistentSqliteBackup(dbBackupPath);
    await cp(config.uploadsDir, uploadsTargetDir, {
      recursive: true,
      force: true,
      errorOnExist: false,
    });

    const dbStat = await stat(dbBackupPath);
    const uploadsStats = await dirStats(uploadsTargetDir);
    const metadata = {
      backupId,
      createdAt,
      initiatedByUserId,
      includes: ['db.sqlite', 'uploads/'],
      excludes: ['outputs/'],
      dbPath: dbBackupPath,
      uploadsPath: uploadsTargetDir,
      dbBytes: dbStat.size,
      uploadsBytes: uploadsStats.bytes,
      filesCount: uploadsStats.files + 1,
      totalBytes: dbStat.size + uploadsStats.bytes,
    };

    await writeFile(path.join(tempDir, 'metadata.json'), JSON.stringify(metadata, null, 2), 'utf8');
    await rename(tempDir, finalDir);

    return {
      backupId,
      createdAt,
      backupDir: finalDir,
      dbBytes: metadata.dbBytes,
      uploadsBytes: metadata.uploadsBytes,
      filesCount: metadata.filesCount,
      totalBytes: metadata.totalBytes,
    };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true });
    throw error;
  }
}
