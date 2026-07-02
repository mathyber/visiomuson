import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';
import { sendOperationalAlertEmail } from '../auth/email.js';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';

type AlertKey = 'readiness_degraded';

type AlertState = {
  active: boolean;
  lastSentAt: number;
  fingerprint: string;
};

const state: Record<AlertKey, AlertState> = {
  readiness_degraded: { active: false, lastSentAt: 0, fingerprint: '' },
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

export function getVerifiedAdminEmails(): string[] {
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

function buildReadinessAlert(): { active: boolean; fingerprint: string; message: string } {
  const dbCheck = checkDatabase();
  const uploadsCheck = checkWritableDir(config.uploadsDir);

  const failed: string[] = [];
  if (!dbCheck.ok) failed.push(`db: ${dbCheck.reason ?? 'failed'}`);
  if (!uploadsCheck.ok) failed.push(`uploads dir: ${uploadsCheck.reason ?? 'failed'}`);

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

async function processAlert(
  key: AlertKey,
  subject: string,
  payload: { active: boolean; fingerprint: string; message: string },
  log: FastifyBaseLogger,
): Promise<void> {
  const now = Date.now();
  const entry = state[key];

  if (payload.active) {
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
    },
    '[alerts] Operational alerts started',
  );
}
