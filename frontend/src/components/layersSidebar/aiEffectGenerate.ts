import { api, ApiError } from '../../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { PaletteSpec } from '@shared/effects/registry.js';
import { verifyAiEffectCandidate, verifyAiProcessorCandidate } from './aiEffectVerify.js';

export type AiGenerationTarget = 'effect' | 'processor';

// Bounds real cost (each attempt is a real OpenAI call, on top of the existing per-user daily
// quota) and guarantees a single generate/fix loop can't run forever on something that just won't
// hold together.
export const MAX_VERIFY_ATTEMPTS = 3;

// Mirrors backend/src/aiEffects/routes.ts's MAX_PROMPT_LENGTH (kept as a separate literal, not a
// shared import — see CLAUDE.md's "shared/ lives inside frontend/ now": backend has zero @shared
// imports today, so there's no module boundary to share this constant through). Used as the
// textarea's `maxLength` so the field can't be typed past what the server will actually accept,
// rather than only surfacing the mismatch as a post-submit 400.
export const MAX_AI_PROMPT_LENGTH = 1000;

// Mirrors backend/src/aiEffects/routes.ts's MAX_PREVIOUS_CODE_LENGTH (same reason as above for it
// being a duplicated literal rather than a shared import). Used to decide *before* spending a
// round-trip whether a failed candidate is even eligible for a targeted /refine fix pass — a
// longer-than-this candidate can only be regenerated from scratch.
export const MAX_AI_PREVIOUS_CODE_LENGTH = 32000;

// The backend can reject a request before it ever produces a candidate to verify — e.g. the
// generated code itself referenced a forbidden identifier (validation_rejected) or the OpenAI
// call itself failed (generation_failed). Both are worth a silent retry: retrying has a real
// chance of succeeding since nothing about the request itself was the problem. moderation_rejected
// is NOT in this set on purpose — that's a judgment on the prompt text itself, which retrying
// unchanged will not affect.
const RETRYABLE_REASONS = new Set(['validation_rejected', 'generation_failed']);

export function isRetryableApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && !!err.reason && RETRYABLE_REASONS.has(err.reason);
}

/** Fire-and-forget: this only feeds the admin generations log (backend generationLog.ts) — never
 * blocks or affects the retry loop, and a failure to report is not worth surfacing to the caller. */
export function reportVerifyOutcome(id: string, result: Awaited<ReturnType<typeof verifyAiEffectCandidate>>): void {
  void api.aiEffects
    .reportVerifyOutcome(
      result.ok
        ? { id, status: 'accepted' }
        : { id, status: 'rejected', reason: result.reason, kind: result.kind },
    )
    .catch(() => {});
}

/** Thrown once MAX_VERIFY_ATTEMPTS is exhausted without a candidate that passed verification —
 * distinct from a genuine request/network error so callers can show a different message for each. */
export class AiEffectGenerationExhaustedError extends Error {}

export interface GeneratedAiEffect {
  code: string;
  paramSchema: ParamSchema;
  /** The AI's own suggested default palette for this effect — see AiEffectPromptSection.tsx. */
  palette?: PaletteSpec;
  /** Balance right after this call spent a credit — null for admins (unmetered). Lets the caller
   * update its displayed balance without a separate round-trip to GET /ai-effects/credits. */
  creditsRemaining: number | null;
}

export type GenerateLoopStep = 'generating' | 'verifying';
export interface GenerateLoopProgress {
  attempt: number;
  maxAttempts: number;
  step: GenerateLoopStep;
}

/**
 * The generate → verify (→ fix on failure) → retry loop behind AiEffectPromptSection's "Generate"
 * action, extracted so it can run headlessly (no live layer or React state needed). All
 * verification happens before returning — the caller only ever sees a candidate confirmed to
 * actually run.
 */
export async function generateVerifiedAiEffect(
  prompt: string,
  seedKey: string,
  onProgress?: (p: GenerateLoopProgress) => void,
  imageDataUrl?: string,
  target: AiGenerationTarget = 'effect',
  modelId?: string,
): Promise<GeneratedAiEffect> {
  const groupId = crypto.randomUUID();
  let action: 'generate' | 'fix' = 'generate';
  let previousCode = '';
  let instruction = '';
  const verifyCandidate = target === 'processor' ? verifyAiProcessorCandidate : verifyAiEffectCandidate;

  for (let attempt = 1; attempt <= MAX_VERIFY_ATTEMPTS; attempt++) {
    onProgress?.({ attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'generating' });

    let response: { id: string; code: string; paramSchema: ParamSchema; palette?: PaletteSpec; creditsRemaining: number | null };
    try {
      response = action === 'generate'
        ? await api.aiEffects.generate(prompt, groupId, attempt, imageDataUrl, target, modelId)
        : await api.aiEffects.refine({ originalPrompt: prompt, previousCode, instruction, imageDataUrl, modelId }, groupId, attempt, target);
    } catch (err) {
      if (isRetryableApiError(err) && attempt < MAX_VERIFY_ATTEMPTS) continue;
      // A *fix* pass that never even produced a candidate is not a dead end the way a failed
      // initial generate is: the previous attempt's code is still the problem, and starting over
      // from scratch is exactly what this loop would do next anyway. Falling back to 'generate'
      // here (instead of throwing) is what keeps a rejected /refine — e.g. the server refusing an
      // over-long `previousCode`, which is how a whole run used to die outright with a raw 400
      // instead of retrying — from aborting the run while attempts remain. Credits/auth errors are
      // excluded: those fail identically on a fresh generate, so retrying only wastes a call.
      const outOfCredits = err instanceof ApiError && (err.status === 402 || err.status === 401 || err.status === 403);
      if (action === 'fix' && !outOfCredits && attempt < MAX_VERIFY_ATTEMPTS) {
        action = 'generate';
        previousCode = '';
        instruction = '';
        continue;
      }
      throw err;
    }
    const { id: logId, code, paramSchema, palette, creditsRemaining } = response;

    onProgress?.({ attempt, maxAttempts: MAX_VERIFY_ATTEMPTS, step: 'verifying' });
    const verified = await verifyCandidate(code, paramSchema, seedKey);
    reportVerifyOutcome(logId, verified);
    if (verified.ok) return { code, paramSchema, palette, creditsRemaining };

    previousCode = code;
    // A compile failure means the code is fundamentally broken — worth a fresh attempt rather
    // than iterating on something that never ran. A runtime failure means it basically worked, so
    // a targeted fix has a better shot than starting over — unless the candidate is too long for
    // the server to accept as `previousCode` at all, in which case a fresh generate is the only
    // move left (the fix call would just come back 400).
    const refinable = code.length <= MAX_AI_PREVIOUS_CODE_LENGTH;
    action = verified.kind === 'compile' || !refinable ? 'generate' : 'fix';
    instruction = `The generated effect didn't work: ${verified.reason}. Fix it so it runs reliably, keeping the overall visual idea intact.`;
  }
  throw new AiEffectGenerationExhaustedError('AI effect generation failed after all attempts');
}
