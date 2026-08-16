/** Single place to tune the QuickJS sandbox's resource budgets. */

/** One-shot budget for compiling generated source into a callable draw() function. A one-time
 * cost (not paid every frame), so generous here has near-zero downside. */
export const AI_SANDBOX_COMPILE_TIMEOUT_MS = 2000;

/**
 * Per-frame budget for a single draw() call. Deliberately well past the 16.6ms 60fps frame
 * budget — a complex AI effect is allowed to cost real fps in preview and real throughput in
 * export, on purpose, to raise the achievable complexity ceiling rather than force everything
 * into a 60fps-shaped box.
 *
 * There is still a hard ceiling this can't cross: QuickJS is a non-JIT interpreter running
 * synchronously on the JS thread (both in VisualizerEngine's main thread and inside
 * OfflineRenderWorker's Worker) — a single draw() call blocks *everything* on that thread for its
 * whole duration (UI interaction in preview; nothing else in the export worker) for as long as it
 * runs. Chrome's own "Page Unresponsive" dialog is driven by seconds of continuous blocking, not
 * milliseconds, so 200ms is still far from that — but expect visibly janky preview interaction
 * (clicks/scrubbing feeling delayed) on frames where a complex effect actually uses this much of
 * its budget, especially with several AI-effect layers stacked in the same frame. That's the
 * accepted tradeoff here: raise the achievable complexity ceiling, accept editor responsiveness
 * cost on the frames that need it.
 *
 * Also: an interrupt firing mid-call is the leading suspect for a rare native QuickJS assertion
 * failure during later cleanup (see AiCustomEffect.dispose()'s catch path) — fewer interrupts in
 * normal operation means less exposure to whatever triggers it.
 */
export const AI_SANDBOX_FRAME_TIMEOUT_MS = 200;

/** Per-effect-instance WASM heap cap. Raised alongside the frame budget — a more complex effect
 * (bigger per-frame data structures: particle arrays, precomputed tables) needs more headroom
 * before a pathological unbounded-allocation loop gets capped. */
export const AI_SANDBOX_MEMORY_LIMIT_BYTES = 48 * 1024 * 1024;
