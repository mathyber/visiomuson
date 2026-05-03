import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';
import { sendOperationalAlertEmail } from '../auth/email.js';
import { db } from '../db/client.js';
import { renderJobs, users } from '../db/schema.js';
import { readWorkerHeartbeatStatus } from '../render/workerHeartbeat.js';

type AlertKey = 'readiness_degraded' | 'render_queue_stuck';

type AlertState = {
  active: boolean;
  lastSentAt: number;
  fingerprint: string;
};

const state: Record<AlertKey, AlertState> = {
  readiness_degraded: { active: false, lastSentAt: 0, fingerprint: '' },
  render_queue_stuck: { active: false, lastSentAt: 0, fingerprint: '' },
};

function checkWritableDir(dir: string): { ok: boolean; reason?: string } {
  const probe = join(dir, `.alert-ready-${process.pid}-${Date.now()}`);
  try {
    writeFileSync(probe, 'ok', 'utf8');
    rmSync(probe, { force: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

function checkDatabase(): { ok: boolean; reason?: string } {
  try {
    db.run(sql`select 1`);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

function checkFfmpeg(): { ok: boolean; reason?: string } {
  const result = spawnSync(config.ffmpegPath, ['-version'], { stdio: 'ignore' });
  if (result.status === 0) return { ok: true };
  return { ok: false, reason: result.error ? String(result.error) : `ffmpeg exit code ${result.status}` };
}

function getVerifiedAdminEmails(): string[] {
  const rows = db
    .select({ email: users.email })
    .from(users)
    .where(
      and(
        eq(users.role, 'admin'),
        eq(users.emailVerified, true),
        eq(users.adminOperationalEmails, true),
      ),
    )
    .all();
  return rows.map((r) => r.email).filter(Boolean);
}

async function sendToAdmins(subject: string, message: string, log: FastifyBaseLogger): Promise<void> {
  const emails = getVerifiedAdminEmails();
  if (emails.length === 0) {
    log.warn({ subject }, '[alerts] No verified admin emails found; skipping alert email');
    return;
  }
  await Promise.all(
    emails.map((email) =>
      sendOperationalAlertEmail(email, subject, message).catch((err: unknown) => {
        log.error({ err, email, subject }, '[alerts] Failed to send operational alert email');
      }),
    ),
  );
}

function formatAge(ms: number): string {
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const remMin = min % 60;
  return `${h}h ${remMin}m`;
}

function buildReadinessAlert(): { active: boolean; fingerprint: string; message: string } {
  const dbCheck = checkDatabase();
  const uploadsCheck = checkWritableDir(config.uploadsDir);
  const outputsCheck = checkWritableDir(config.outputsDir);
  const ffmpegCheck = checkFfmpeg();
  const workerCheck = readWorkerHeartbeatStatus();

  const failed: string[] = [];
  if (!dbCheck.ok) failed.push(`db: ${dbCheck.reason ?? 'failed'}`);
  if (!uploadsCheck.ok) failed.push(`uploads dir: ${uploadsCheck.reason ?? 'failed'}`);
  if (!outputsCheck.ok) failed.push(`outputs dir: ${outputsCheck.reason ?? 'failed'}`);
  if (!ffmpegCheck.ok) failed.push(`ffmpeg: ${ffmpegCheck.reason ?? 'failed'}`);
  if (!workerCheck.ok) {
    const ageSuffix = typeof workerCheck.ageMs === 'number' ? ` (age ${formatAge(workerCheck.ageMs)})` : '';
    failed.push(`worker heartbeat: ${workerCheck.reason ?? 'failed'}${ageSuffix}`);
  }

  const active = failed.length > 0;
  const message = active
    ? `Readiness degraded on ${new Date().toISOString()}\n\nFailed checks:\n- ${failed.join('\n- ')}`
    : `Readiness recovered on ${new Date().toISOString()}`;

  return {
    active,
    fingerprint: failed.join('|'),
    message,
  };
}

function buildQueueAlert(): { active: boolean; fingerprint: string; message: string } {
  const now = Date.now();
  const queuedRow = db
    .select({ oldestCreatedAt: sql<number | null>`min(${renderJobs.createdAt})` })
    .from(renderJobs)
    .where(eq(renderJobs.status, 'queued'))
    .get();
  const processingRow = db
    .select({ oldestStartedAt: sql<number | null>`min(${renderJobs.startedAt})` })
    .from(renderJobs)
    .where(and(eq(renderJobs.status, 'processing'), sql`${renderJobs.startedAt} is not null`))
    .get();

  const queuedAgeMs = queuedRow?.oldestCreatedAt ? now - queuedRow.oldestCreatedAt : 0;
  const processingAgeMs = processingRow?.oldestStartedAt ? now - processingRow.oldestStartedAt : 0;

  const flags: string[] = [];
  if (queuedAgeMs > config.alertsQueueStuckMs) {
    flags.push(`oldest queued job age ${formatAge(queuedAgeMs)} (threshold ${formatAge(config.alertsQueueStuckMs)})`);
  }
  if (processingAgeMs > config.alertsProcessingStuckMs) {
    flags.push(`oldest processing job age ${formatAge(processingAgeMs)} (threshold ${formatAge(config.alertsProcessingStuckMs)})`);
  }

  const active = flags.length > 0;
  const message = active
    ? `Render queue degradation on ${new Date().toISOString()}\n\nSignals:\n- ${flags.join('\n- ')}`
    : `Render queue recovered on ${new Date().toISOString()}`;

  return {
    active,
    fingerprint: flags.join('|'),
    message,
  };
}

async function processAlert(
  key: AlertKey,
  subject: string,
  payload: { active: boolean; fingerprint: string; message: string },
  log: FastifyBaseLogger,
): Promise<void> {
  const now = Date.now();
  const entry = state[key];

  if (payload.active) {
    // Notify once per incident; don't resend while the incident stays active.
    const shouldNotify = !entry.active;
    if (shouldNotify) {
      await sendToAdmins(subject, payload.message, log);
      entry.lastSentAt = now;
      entry.fingerprint = payload.fingerprint;
    }
    entry.active = true;
    return;
  }

  if (entry.active) {
    await sendToAdmins(`${subject} recovered`, payload.message, log);
  }
  entry.active = false;
  entry.fingerprint = '';
}

export function startOperationalAlerts(log: FastifyBaseLogger): void {
  if (!config.alertsEnabled) {
    log.info('[alerts] Operational alerts disabled');
    return;
  }

  const run = async () => {
    try {
      await processAlert('readiness_degraded', 'Readiness degraded', buildReadinessAlert(), log);
      await processAlert('render_queue_stuck', 'Render queue stuck', buildQueueAlert(), log);
    } catch (err) {
      log.error({ err }, '[alerts] Tick failed');
    }
  };

  void run();
  setInterval(() => {
    void run();
  }, Math.max(10_000, config.alertsPollMs));

  log.info(
    {
      pollMs: config.alertsPollMs,
      cooldownMs: config.alertsCooldownMs,
      queueStuckMs: config.alertsQueueStuckMs,
      processingStuckMs: config.alertsProcessingStuckMs,
    },
    '[alerts] Operational alerts started',
  );
}
