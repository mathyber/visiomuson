/** Single place to tune the QuickJS sandbox's resource budgets. */

/** One-shot budget for compiling generated source into a callable draw() function. */
export const AI_SANDBOX_COMPILE_TIMEOUT_MS = 200;

/** Per-frame budget for a single draw() call. Frame budget at 60fps is ~16.6ms shared with
 * everything else (other layers, compositing, encode on the offline path) — this leaves room
 * for a few concurrent AI-effect layers without any single one dominating the frame.
 * Kept a bit looser than the bare minimum on purpose: an interrupt firing mid-call is the
 * leading suspect for a rare native QuickJS assertion failure during later cleanup (see
 * AiCustomEffect.dispose()'s catch path) — fewer interrupts in normal operation means less
 * exposure to whatever triggers it, at the cost of a slightly larger worst-case stall. */
export const AI_SANDBOX_FRAME_TIMEOUT_MS = 8;

/** Per-effect-instance WASM heap cap. Generous for canvas-drawing logic operating on values the
 * host already computed, while bounding a pathological unbounded-allocation loop. */
export const AI_SANDBOX_MEMORY_LIMIT_BYTES = 16 * 1024 * 1024;
