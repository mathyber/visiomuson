import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { renderJobs } from '../db/schema.js';
import { config } from '../config.js';
import { runRenderJobOutOfProcess } from './childProcess.js';
import type { RenderSettings } from './worker.js';
import { generateRenderThumbnail } from './thumbnail.js';
import { writeWorkerHeartbeat } from './workerHeartbeat.js';
import { recalculateUserStorageStats } from '../storage/stats.js';

type JobStatus = 'queued' | 'processing' | 'done' | 'error' | 'cancelled';

type RunningJob = {
  controller: AbortController;
};

const DEFAULT_CONCURRENCY = 1;
const WORKER_TICK_MS = 400;
const CANCEL_CHECK_MS = 1000;
const PROGRESS_PERSIST_MS = 1000;
const HEARTBEAT_TICK_MS = 2000;
const maxRetries = config.maxRenderRetries;

const progressPersistTs = new Map<string, number>();
const runningJobs = new Map<string, RunningJob>();
const thumbnailJobsInProgress = new Set<string>();
const maxConcurrent = Number(process.env.RENDER_WORKER_CONCURRENCY ?? DEFAULT_CONCURRENCY);

function isTerminalStatus(status: unknown): status is JobStatus {
  return status === 'done' || status === 'error' || status === 'cancelled';
}

function parseStoredSettings(raw: string): RenderSettings | null {
  try {
    return JSON.parse(raw) as RenderSettings;
  } catch {
    return null;
  }
}

function findInputAudioPath(jobId: string): string | null {
  const jobDir = join(config.outputsDir, jobId);
  if (!existsSync(jobDir)) return null;
  const fileName = readdirSync(jobDir).find(name => name.startsWith('input'));
  if (!fileName) return null;
  return join(jobDir, fileName);
}

function scheduleThumbnail(jobId: string, outputPath: string): void {
  if (thumbnailJobsInProgress.has(jobId)) return;
  thumbnailJobsInProgress.add(jobId);

  const thumbnailPath = join(config.outputsDir, jobId, 'thumb.jpg');
  void generateRenderThumbnail(config.ffmpegPath, outputPath, thumbnailPath)
    .then((ok) => {
      if (!ok) return;
      db.update(renderJobs)
        .set({ thumbnailPath })
        .where(eq(renderJobs.id, jobId))
        .run();
      const row = db.select({ userId: renderJobs.userId }).from(renderJobs).where(eq(renderJobs.id, jobId)).get();
      if (row?.userId) {
        recalculateUserStorageStats(row.userId);
      }
    })
    .finally(() => {
      thumbnailJobsInProgress.delete(jobId);
    });
}

// Error codes that are deterministic — retrying will always produce the same result
const NON_RETRIABLE_CODES = new Set([
  'RENDER_OOM',
  'RENDER_IMAGE_NOT_FOUND',
  'RENDER_KILLED',
  'RENDER_BROWSER_UNAVAILABLE',
]);

function classifyErrorCode(errorText: string): string {
  const t = errorText.toLowerCase();
  if (
    t.includes('browser render unavailable') ||
    t.includes('playwright install') ||
    t.includes('browsertype.launch: executable doesn')
  ) return 'RENDER_BROWSER_UNAVAILABLE';
  if (t.includes('sigkill') || t.includes('killed')) return 'RENDER_KILLED';
  if (t.includes('ffmpeg')) return 'RENDER_FFMPEG_FAILED';
  if (t.includes('cancelled')) return 'RENDER_CANCELLED';
  if (t.includes('image not found')) return 'RENDER_IMAGE_NOT_FOUND';
  if (t.includes('audio')) return 'RENDER_AUDIO_FAILED';
  if (t.includes('out of memory') || t.includes('heap')) return 'RENDER_OOM';
  return 'RENDER_FAILED';
}

function persistPatch(jobId: string, patch: Partial<{ status: JobStatus; progress: number; error?: string; errorCode?: string; outputPath?: string; retryCount?: number; startedAt?: number | null }>): void {
  const now = Date.now();
  const status = patch.status;
  const isTerminal = isTerminalStatus(status);
  const shouldPersistProgress = typeof patch.progress === 'number' && (
    isTerminal || now - (progressPersistTs.get(jobId) ?? 0) >= PROGRESS_PERSIST_MS
  );

  if (!status && !shouldPersistProgress && patch.error === undefined && patch.errorCode === undefined && patch.outputPath === undefined && patch.retryCount === undefined) return;

  const dbPatch: Partial<{
    status: JobStatus;
    progress: number;
    error: string | null;
    errorCode: string | null;
    retryCount: number;
    outputPath: string | null;
    startedAt: number | null;
    completedAt: number | null;
  }> = {};

  if (status) dbPatch.status = status;
  if (shouldPersistProgress && typeof patch.progress === 'number') {
    dbPatch.progress = patch.progress;
    progressPersistTs.set(jobId, now);
  }
  if (patch.error !== undefined) dbPatch.error = patch.error ?? null;
  if (patch.errorCode !== undefined) dbPatch.errorCode = patch.errorCode ?? null;
  if (patch.retryCount !== undefined) dbPatch.retryCount = patch.retryCount;
  if (patch.outputPath !== undefined) dbPatch.outputPath = patch.outputPath ?? null;
  if (patch.startedAt !== undefined) dbPatch.startedAt = patch.startedAt ?? null;
  if (isTerminal) dbPatch.completedAt = now;

  if (Object.keys(dbPatch).length > 0) {
    db.update(renderJobs).set(dbPatch).where(eq(renderJobs.id, jobId)).run();
    if (isTerminal) progressPersistTs.delete(jobId);
  }

  if (status === 'done' && patch.outputPath) {
    const row = db.select({ userId: renderJobs.userId }).from(renderJobs).where(eq(renderJobs.id, jobId)).get();
    if (row?.userId) {
      recalculateUserStorageStats(row.userId);
    }
    scheduleThumbnail(jobId, patch.outputPath);
  }
}

function handleJobFailure(jobId: string, err: unknown): void {
  const reason = String(err);
  const errorCode = classifyErrorCode(reason);

  // Deterministic errors — result is the same on every retry, go straight to terminal
  if (NON_RETRIABLE_CODES.has(errorCode)) {
    persistPatch(jobId, { status: 'error', error: reason, errorCode });
    return;
  }

  const row = db
    .select({ id: renderJobs.id, retryCount: renderJobs.retryCount })
    .from(renderJobs)
    .where(eq(renderJobs.id, jobId))
    .get();
  if (!row) return;

  const nextRetryCount = (row.retryCount ?? 0) + 1;
  if (nextRetryCount <= maxRetries) {
    persistPatch(jobId, {
      status: 'queued',
      progress: 0,
      error: `Retry ${nextRetryCount}/${maxRetries}: ${reason}`,
      errorCode,
      retryCount: nextRetryCount,
      startedAt: null,
    });
    return;
  }

  persistPatch(jobId, {
    status: 'error',
    error: `Quarantined after ${maxRetries} retries. Last error: ${reason}`,
    errorCode: 'QUARANTINED_MAX_RETRIES',
    retryCount: nextRetryCount,
  });
}

function claimNextQueuedJob(): { id: string; settings: string } | null {
  while (true) {
    const next = db
      .select({ id: renderJobs.id, settings: renderJobs.settings })
      .from(renderJobs)
      .where(eq(renderJobs.status, 'queued'))
      .orderBy(asc(renderJobs.createdAt), asc(renderJobs.id))
      .limit(1)
      .get();

    if (!next) return null;

    const result = db.update(renderJobs)
      .set({ status: 'processing', progress: 0, error: null, errorCode: null, completedAt: null, startedAt: Date.now() })
      .where(and(eq(renderJobs.id, next.id), eq(renderJobs.status, 'queued')))
      .run() as { changes?: number };

    // Another worker/process claimed this job between SELECT and UPDATE.
    // Keep scanning until we either claim one ourselves or the queue is empty.
    if ((result.changes ?? 0) === 0) continue;

    return next;
  }
}

function startJob(jobId: string, rawSettings: string): void {
  const settings = parseStoredSettings(rawSettings);
  const audioFilePath = findInputAudioPath(jobId);
  const outputPath = join(config.outputsDir, jobId, 'output.mp4');

  if (!settings || !audioFilePath) {
    persistPatch(jobId, { status: 'error', error: 'Failed to restore render job' });
    return;
  }

  const controller = new AbortController();
  runningJobs.set(jobId, { controller });

  runRenderJobOutOfProcess(
    jobId,
    audioFilePath,
    settings,
    outputPath,
    controller.signal,
    {
      onUpdate: (patch) => {
        if (patch.status === 'error') return;
        persistPatch(jobId, patch);
      },
    },
  ).catch((err: unknown) => {
    if (controller.signal.aborted) {
      persistPatch(jobId, { status: 'cancelled', errorCode: 'USER_CANCELLED' });
    } else {
      handleJobFailure(jobId, err);
    }
  }).finally(() => {
    runningJobs.delete(jobId);
  });
}

function abortCancelledJobs(): void {
  if (runningJobs.size === 0) return;
  const cancelled = db
    .select({ id: renderJobs.id })
    .from(renderJobs)
    .where(eq(renderJobs.status, 'cancelled'))
    .all();
  for (const job of cancelled) {
    const running = runningJobs.get(job.id);
    if (running && !running.controller.signal.aborted) running.controller.abort();
  }
}

function workerTick(): void {
  while (runningJobs.size < maxConcurrent) {
    const claimed = claimNextQueuedJob();
    if (!claimed) break;
    startJob(claimed.id, claimed.settings);
  }
}

function recoverStuckJobs(): void {
  const stuckJobs = db
    .select({ id: renderJobs.id, retryCount: renderJobs.retryCount })
    .from(renderJobs)
    .where(eq(renderJobs.status, 'processing'))
    .all();

  for (const job of stuckJobs) {
    const nextRetryCount = (job.retryCount ?? 0) + 1;

    if (nextRetryCount <= maxRetries) {
      persistPatch(job.id, {
        status: 'queued',
        progress: 0,
        error: `Retry ${nextRetryCount}/${maxRetries}: worker restarted while rendering`,
        errorCode: 'RENDER_WORKER_RESTARTED',
        retryCount: nextRetryCount,
        startedAt: null,
      });
      continue;
    }

    persistPatch(job.id, {
      status: 'error',
      progress: 0,
      error: `Quarantined after ${maxRetries} retries. Last error: worker restarted while rendering`,
      errorCode: 'QUARANTINED_MAX_RETRIES',
      retryCount: nextRetryCount,
    });
  }
}

async function main(): Promise<void> {
  recoverStuckJobs();
  setInterval(workerTick, WORKER_TICK_MS);
  setInterval(abortCancelledJobs, CANCEL_CHECK_MS);
  setInterval(writeWorkerHeartbeat, HEARTBEAT_TICK_MS);
  writeWorkerHeartbeat();
  workerTick();
}

void main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[render-worker] fatal error', err);
  process.exit(1);
});
