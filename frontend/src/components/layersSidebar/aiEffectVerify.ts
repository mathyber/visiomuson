import { AiCustomEffect, type FaultKind } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import type { Ctx2D } from '@shared/canvas.js';
import { makeVisualPreviewAudioData, DEFAULT_VISUAL_PREVIEW_BIAS } from '../../visualizer/previewFakeAudio.js';
import { getPalette, DEFAULT_PALETTE } from '../../visualizer/palettes.js';

const VERIFY_WIDTH = 320;
const VERIFY_HEIGHT = 180;
// A throwaway instance run back-to-back has no excuse for a transient failure the way a real
// on-screen layer competing with other layers/system load does — a much lower bar than the 120
// frames real playback tolerates is enough for a confident verdict here.
const VERIFY_FAILURE_THRESHOLD = 15;
// Only needs to exceed the failure threshold by a bit — once faulted, the loop exits early anyway.
const VERIFY_MAX_FRAMES = 25;

export type VerifyResult = { ok: true } | { ok: false; reason: string; kind: FaultKind };

/**
 * Compiles and runs `code` against synthetic audio data in an isolated, disposable sandbox
 * instance — never touches the real per-layer cached effect or `layer.effectParams` — so an
 * auto-retry candidate can be confirmed working *before* it's ever shown on screen, instead of
 * the user watching the live layer flicker through broken intermediate attempts.
 *
 * Yields between frames (real per-frame time can be up to AI_SANDBOX_FRAME_TIMEOUT_MS) so this
 * genuinely runs in the background rather than blocking the main thread/UI for however long the
 * full test takes.
 */
export async function verifyAiEffectCandidate(
  code: string,
  paramSchema: Record<string, unknown>,
  paramValues: Record<string, unknown>,
  layerId: string,
): Promise<VerifyResult> {
  const canvas = document.createElement('canvas');
  canvas.width = VERIFY_WIDTH;
  canvas.height = VERIFY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: true }; // can't verify in this environment — don't block on that alone

  const effect = new AiCustomEffect(VERIFY_FAILURE_THRESHOLD);
  effect.reseedFromLayerKey(layerId);
  const params = { aiSource: code, aiParamSchema: paramSchema, ...paramValues };
  const palette = getPalette(DEFAULT_PALETTE);

  try {
    await effect.warmUp(params);
    let issue = effect.getRuntimeIssue();

    for (let i = 0; i < VERIFY_MAX_FRAMES && !issue; i++) {
      const data = makeVisualPreviewAudioData(i / 60, DEFAULT_VISUAL_PREVIEW_BIAS);
      effect.draw(ctx as unknown as Ctx2D, data, VERIFY_WIDTH, VERIFY_HEIGHT, palette, params);
      issue = effect.getRuntimeIssue();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    return issue ? { ok: false, reason: issue.message, kind: issue.kind } : { ok: true };
  } finally {
    effect.dispose();
  }
}
