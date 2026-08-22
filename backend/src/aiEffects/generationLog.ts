import { and, desc, eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { aiEffectGenerations, users } from '../db/schema.js';

export type GenerationKind = 'generate' | 'refine' | 'story';
export type GenerationTarget = 'effect' | 'processor';
export type GenerationOutcome = 'ok' | 'moderation_rejected' | 'generation_failed' | 'validation_rejected';
export type VerifyStatus = 'accepted' | 'rejected';
export type VerifyFaultKind = 'compile' | 'runtime';

export interface RecordGenerationInput {
  userId: string;
  kind: GenerationKind;
  /** 'effect' or 'processor' — see aiEffects/routes.ts's resolveGenerationTarget(). aiStory/routes.ts's
   * `kind: 'story'` calls always generate an effect, so they pass 'effect' too. */
  target: GenerationTarget;
  groupId: string;
  attemptNumber: number;
  prompt: string;
  instruction: string | null;
  code: string | null;
  paramSchema: unknown;
  outcome: GenerationOutcome;
  /** Whether a reference image was attached to this call — undefined/omitted (e.g. aiStory/routes.ts,
   * which has no image-attach at all) is treated as false. The image itself is never stored here,
   * only this fact — see schema.ts's doc comment on the column. */
  hadImage?: boolean;
}

/** Called once per backend /generate or /refine call, regardless of outcome — this is the honest
 * record of what actually went to and came back from the LLM. Returns the row id so the client can
 * report back its own verify outcome (accepted/rejected + why) once sandbox verification finishes,
 * since that only happens in the browser and the backend has no other way to learn it. */
export function recordGeneration(input: RecordGenerationInput): string {
  const id = nanoid();
  db.insert(aiEffectGenerations)
    .values({
      id,
      userId: input.userId,
      createdAt: Date.now(),
      kind: input.kind,
      target: input.target,
      groupId: input.groupId,
      attemptNumber: input.attemptNumber,
      prompt: input.prompt,
      instruction: input.instruction,
      code: input.code,
      paramSchema: input.paramSchema === undefined ? null : JSON.stringify(input.paramSchema),
      outcome: input.outcome,
      hadImage: input.hadImage ?? false,
    })
    .run();
  return id;
}

/** Only the row's own owner can report a verify outcome for it — returns false (caller 403s/404s)
 * if `id` doesn't exist or belongs to a different user. */
export function recordVerifyOutcome(
  id: string,
  userId: string,
  status: VerifyStatus,
  reason: string | null,
  kind: VerifyFaultKind | null,
): boolean {
  const existing = db.select({ userId: aiEffectGenerations.userId }).from(aiEffectGenerations).where(eq(aiEffectGenerations.id, id)).get();
  if (!existing || existing.userId !== userId) return false;
  db.update(aiEffectGenerations)
    .set({ verifyStatus: status, verifyReason: reason, verifyKind: kind })
    .where(eq(aiEffectGenerations.id, id))
    .run();
  return true;
}

/** Count of already-recorded /generate or /refine calls for this exact (userId, groupId) pair —
 * used by the credit-charging logic in aiEffects/routes.ts to tell a genuinely new generation
 * session (a fresh, client-random groupId) apart from an automatic retry within the SAME session
 * (aiEffectGenerate.ts's verify/fix loop reuses one groupId across up to MAX_VERIFY_ATTEMPTS
 * backend calls when the model's output fails validation or the sandbox verify step). */
export function countGenerationsInGroup(userId: string, groupId: string): number {
  return db
    .select({ count: sql<number>`count(*)` })
    .from(aiEffectGenerations)
    .where(and(eq(aiEffectGenerations.userId, userId), eq(aiEffectGenerations.groupId, groupId)))
    .get()?.count ?? 0;
}

export function listGenerations() {
  return db
    .select({
      id: aiEffectGenerations.id,
      userId: aiEffectGenerations.userId,
      userEmail: users.email,
      createdAt: aiEffectGenerations.createdAt,
      kind: aiEffectGenerations.kind,
      target: aiEffectGenerations.target,
      groupId: aiEffectGenerations.groupId,
      attemptNumber: aiEffectGenerations.attemptNumber,
      prompt: aiEffectGenerations.prompt,
      instruction: aiEffectGenerations.instruction,
      code: aiEffectGenerations.code,
      paramSchema: aiEffectGenerations.paramSchema,
      outcome: aiEffectGenerations.outcome,
      verifyStatus: aiEffectGenerations.verifyStatus,
      verifyReason: aiEffectGenerations.verifyReason,
      verifyKind: aiEffectGenerations.verifyKind,
      hadImage: aiEffectGenerations.hadImage,
    })
    .from(aiEffectGenerations)
    .leftJoin(users, eq(users.id, aiEffectGenerations.userId))
    .orderBy(desc(aiEffectGenerations.createdAt))
    .all();
}

export function deleteGeneration(id: string): boolean {
  const existing = db.select({ id: aiEffectGenerations.id }).from(aiEffectGenerations).where(eq(aiEffectGenerations.id, id)).get();
  if (!existing) return false;
  db.delete(aiEffectGenerations).where(eq(aiEffectGenerations.id, id)).run();
  return true;
}
