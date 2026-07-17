import { createHash } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { clientErrors } from '../db/schema.js';

export type ClientErrorSource = 'window_error' | 'unhandled_rejection' | 'react_boundary';

export interface RecordClientErrorInput {
  message: string;
  stack: string | null;
  source: ClientErrorSource;
  url: string;
  userAgent: string;
  userId: string | null;
}

function computeFingerprint(message: string, stack: string | null): string {
  // First two stack frames are enough to tell "same bug" apart from "different bug,
  // same top-level message" without being so specific that harmless line-number churn
  // (minified builds, etc.) splits one bug into many rows.
  const stackFrames = (stack ?? '').split('\n').slice(1, 3).join('\n');
  return createHash('sha256').update(`${message}\n${stackFrames}`).digest('hex');
}

export function recordClientError(input: RecordClientErrorInput): void {
  const fingerprint = computeFingerprint(input.message, input.stack);
  const now = Date.now();

  const existing = db
    .select({ id: clientErrors.id, occurrenceCount: clientErrors.occurrenceCount })
    .from(clientErrors)
    .where(eq(clientErrors.fingerprint, fingerprint))
    .get();

  if (existing) {
    db.update(clientErrors)
      .set({
        occurrenceCount: existing.occurrenceCount + 1,
        lastSeenAt: now,
        // A resolved error recurring means it wasn't actually fixed (or regressed) — reopen it.
        resolved: false,
      })
      .where(eq(clientErrors.id, existing.id))
      .run();
    return;
  }

  db.insert(clientErrors)
    .values({
      id: nanoid(),
      fingerprint,
      message: input.message,
      stack: input.stack,
      source: input.source,
      url: input.url,
      userAgent: input.userAgent,
      userId: input.userId,
      occurrenceCount: 1,
      firstSeenAt: now,
      lastSeenAt: now,
      resolved: false,
    })
    .run();
}

export function listClientErrors() {
  return db
    .select()
    .from(clientErrors)
    .orderBy(desc(clientErrors.lastSeenAt))
    .all();
}

export function setClientErrorResolved(id: string, resolved: boolean): boolean {
  const existing = db.select({ id: clientErrors.id }).from(clientErrors).where(eq(clientErrors.id, id)).get();
  if (!existing) return false;
  db.update(clientErrors).set({ resolved }).where(eq(clientErrors.id, id)).run();
  return true;
}

export function deleteClientError(id: string): boolean {
  const existing = db.select({ id: clientErrors.id }).from(clientErrors).where(eq(clientErrors.id, id)).get();
  if (!existing) return false;
  db.delete(clientErrors).where(eq(clientErrors.id, id)).run();
  return true;
}
