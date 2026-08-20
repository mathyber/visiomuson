import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { userAiCredits } from '../db/schema.js';
import { getAiEffectsSettings } from './settings.js';

export interface CreditStatus {
  balance: number;
  dailyGrant: number;
  /** Non-expiring, admin-granted balance — see schema.ts's doc comment on userAiCredits. Spent
   * only once `balance` (today's daily allowance) is exhausted. */
  bonusBalance: number;
}

interface CreditRow {
  balance: number;
  lastGrantDate: string;
  bonusBalance: number;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Reads the user's row, lazily resetting `balance` to today's grant if it's stale (a new UTC
 * day, or no row yet) — this is the only place daily balances ever change day-to-day, there is no
 * cron/reset job. Never accumulates: a day the user didn't touch just gets overwritten to the
 * fresh grant the next time they show up, not added on top of whatever was left.
 * `bonusBalance` is untouched by this reset — it only changes via adjustBonusCredits(). */
function resolveRow(userId: string, dailyGrant: number): CreditRow {
  const today = todayUtc();
  const existing = db.select().from(userAiCredits).where(eq(userAiCredits.userId, userId)).get();
  if (existing && existing.lastGrantDate === today) return existing;

  const bonusBalance = existing?.bonusBalance ?? 0;
  const next = { userId, balance: dailyGrant, lastGrantDate: today, bonusBalance, updatedAt: Date.now() };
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
  return { balance: row.balance, dailyGrant: dailyCreditGrant, bonusBalance: row.bonusBalance };
}

/** Spends one credit if the user has any left — today's daily allowance first, falling back to
 * the non-expiring bonus balance once that's at 0. Called by aiEffects/routes.ts's
 * chargeForAttempt(), before the OpenAI call is made, for the first /generate or /refine attempt
 * in a billable sequence — an attempt that fails moderation or generation is still real cost, so
 * it still counts against the allowance regardless of outcome. Not called at all for a retry
 * chargeForAttempt() recognizes as a free continuation of the same user action (see its own doc
 * comment) — this function has no notion of that distinction itself, it just spends one credit
 * unconditionally whenever it's invoked. */
export function consumeCredit(userId: string): { ok: boolean; status: CreditStatus } {
  const { dailyCreditGrant } = getAiEffectsSettings();
  const row = resolveRow(userId, dailyCreditGrant);

  if (row.balance > 0) {
    const balance = row.balance - 1;
    db.update(userAiCredits).set({ balance, updatedAt: Date.now() }).where(eq(userAiCredits.userId, userId)).run();
    return { ok: true, status: { balance, dailyGrant: dailyCreditGrant, bonusBalance: row.bonusBalance } };
  }

  if (row.bonusBalance > 0) {
    const bonusBalance = row.bonusBalance - 1;
    db.update(userAiCredits).set({ bonusBalance, updatedAt: Date.now() }).where(eq(userAiCredits.userId, userId)).run();
    return { ok: true, status: { balance: 0, dailyGrant: dailyCreditGrant, bonusBalance } };
  }

  return { ok: false, status: { balance: 0, dailyGrant: dailyCreditGrant, bonusBalance: 0 } };
}

/** Admin-only grant (positive delta) or revoke (negative delta) of the non-expiring bonus
 * balance — the foundation for a future paid top-up flow, with no purchase path yet. Result is
 * clamped at 0. Ensures the user's row exists first via resolveRow(), so this works even for a
 * user who has never touched AI effects yet. */
export function adjustBonusCredits(userId: string, delta: number): CreditStatus {
  const { dailyCreditGrant } = getAiEffectsSettings();
  const row = resolveRow(userId, dailyCreditGrant);
  const bonusBalance = Math.max(0, row.bonusBalance + delta);
  db.update(userAiCredits).set({ bonusBalance, updatedAt: Date.now() }).where(eq(userAiCredits.userId, userId)).run();
  return { balance: row.balance, dailyGrant: dailyCreditGrant, bonusBalance };
}
