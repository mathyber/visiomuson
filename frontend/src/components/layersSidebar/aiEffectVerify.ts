import type { ParamSchema } from '@shared/effects/definitions.js';
import AiEffectVerifyWorkerCtor from './aiEffectVerifyWorker?worker';
import type { VerifyResult, VerifyWorkerRequest, VerifyWorkerResponse } from './aiEffectVerifyWorker.js';

export type { VerifyResult };

/**
 * Compiles and runs `code` against the worst case it can plausibly be pushed to — 4K canvas, every
 * declared parameter at its own maximum, and both audio extremes (silence, full-scale peak) on top
 * of a normal animated pass. Never touches the real per-layer cached effect or
 * `layer.effectParams`, so a candidate can be confirmed to hold up *before* it's ever shown on
 * screen or reaches a real render.
 *
 * The point isn't to guess what the user will actually do — it's that whatever the schema and
 * canvas make *possible*, the user (or a full offline export walking the entire track) can
 * actually reach, so that's what has to be checked, not just the pleasant default case.
 *
 * Runs entirely inside a dedicated Worker (aiEffectVerifyWorker.ts, OffscreenCanvas) rather than on
 * the calling thread: the actual stress test is deliberately the heaviest draw this codebase ever
 * asks a sandboxed effect to do (4K, every param maxed), and each individual sandboxed frame can
 * take up to AI_SANDBOX_FRAME_TIMEOUT_MS — synchronous, so running it on the main thread visibly
 * janked the page despite yielding between frames. The Worker doesn't make the check any lighter,
 * it just keeps that unavoidable weight off the thread the UI runs on.
 */
export function verifyAiEffectCandidate(code: string, paramSchema: ParamSchema, layerId: string): Promise<VerifyResult> {
  return runVerifyInWorker('effect', code, paramSchema, layerId);
}

/** Same worst-case stress strategy as `verifyAiEffectCandidate`, for the 'aiCustom' processor
 * chain step's `process()` instead of a generator's `draw()` — see that function's doc comment
 * for the full rationale. */
export function verifyAiProcessorCandidate(code: string, paramSchema: ParamSchema, layerId: string): Promise<VerifyResult> {
  return runVerifyInWorker('processor', code, paramSchema, layerId);
}

function runVerifyInWorker(target: 'effect' | 'processor', code: string, paramSchema: ParamSchema, layerId: string): Promise<VerifyResult> {
  return new Promise((resolve, reject) => {
    const worker = new AiEffectVerifyWorkerCtor();

    worker.onmessage = (e: MessageEvent<VerifyWorkerResponse>) => {
      worker.terminate();
      const msg = e.data;
      if (msg.type === 'result') resolve(msg.result);
      else reject(new Error(msg.message));
    };
    worker.onerror = (ev) => {
      worker.terminate();
      reject(new Error(ev.message || 'AI effect verification worker failed'));
    };

    worker.postMessage({ type: 'verify', target, code, paramSchema, layerId } satisfies VerifyWorkerRequest);
  });
}
