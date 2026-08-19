import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { userAiCredits } from '../db/schema.js';
import { getAiEffectsSettings } from './settings.js';

export interface CreditStatus {
  balance: number;
  dailyGrant: number;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Reads the user's row, lazily resetting it to today's grant if it's stale (a new UTC day, or no
 * row yet) — this is the only place balances ever change day-to-day, there is no cron/reset job.
 * Never accumulates: a day the user didn't touch just gets overwritten to the fresh grant the next
 * time they show up, not added on top of whatever was left. */
function resolveRow(userId: string, dailyGrant: number): { balance: number; lastGrantDate: string } {
  const today = todayUtc();
  const existing = db.select().from(userAiCredits).where(eq(userAiCredits.userId, userId)).get();
  if (existing && existing.lastGrantDate === today) return existing;

  const next = { userId, balance: dailyGrant, lastGrantDate: today, updatedAt: Date.now() };
  if (existing) {
    db.update(userAiCredits).set(next).where(eq(userAiCredits.userId, userId)).run();
  } else {
    db.insert(userAiCredits).values(next).run();
  }
  return next;
}

/** Read-only balance check — does not consume anything. Used to show "N/day left" in the UI. */
export function getCreditStatus(userId: string): CreditStatus {
  const { dailyCreditGrant } = getAiEffectsSettings();
  const row = resolveRow(userId, dailyCreditGrant);
  return { balance: row.balance, dailyGrant: dailyCreditGrant };
}

/** Spends one credit if the user has any left. Called once per /generate or /refine attempt,
 * before the OpenAI call is made — same placement as the existing per-user rate limiter, and for
 * the same reason: an attempt that fails moderation or generation is still real cost, so it still
 * counts against the daily allowance regardless of outcome. */
export function consumeCredit(userId: string): { ok: boolean; status: CreditStatus } {
  const { dailyCreditGrant } = getAiEffectsSettings();
  const row = resolveRow(userId, dailyCreditGrant);
  if (row.balance <= 0) {
    return { ok: false, status: { balance: 0, dailyGrant: dailyCreditGrant } };
  }
  const balance = row.balance - 1;
  db.update(userAiCredits).set({ balance, updatedAt: Date.now() }).where(eq(userAiCredits.userId, userId)).run();
  return { ok: true, status: { balance, dailyGrant: dailyCreditGrant } };
}
