import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Built-in ("Встроенные") plugin processor — a fading motion trail: every frame's picture is
 * stamped onto a persistent offscreen history canvas, brightness-blended so a moving bright shape
 * leaves a streak that a slow fade then erodes over the next few frames. `output` just shows the
 * accumulated history.
 *
 * Two things had to line up for this to actually show anything (first version didn't): the fade
 * step must erase toward transparent with `destination-out` (not darken toward black with
 * `source-over`) so a layer with real transparency (nothing behind it, or drawn on a mostly-empty
 * canvas) actually fades out instead of decaying into an opaque black rectangle that blots out
 * whatever is composited underneath this layer; and the new frame must be stamped with `lighten`
 * (not the default `source-over`) so it raises brightness where it's brighter instead of
 * *replacing* the still-fading pixels underneath — a full-frame image is opaque everywhere, so a
 * plain `source-over` stamp at alpha 1 would completely overwrite every pixel of the fading trail
 * each frame, making the fade step pointless. `lighten`'s composite result (per the CSS
 * Compositing/Blending spec canvas follows) is well-defined against a partially transparent
 * destination — alpha unions via the standard source-over formula, color blends only in the
 * overlap — so no opaque-buffer workaround is needed for it to behave.
 *
 * `intensity` controls how slowly the trail fades — higher means a longer-lived ghost.
 *
 * Unlike every other processor here, this one is genuinely stateful across frames, not just a pure
 * function of `timeSec` — scrubbing the timeline or re-exporting will accumulate whatever frames
 * actually got rendered along the way, not reproduce one exact "trail shape" for a given time. That
 * is the feature, not a bug (a real accumulation buffer works the same way), but it does mean this
 * processor's look is *not* deterministic under a seek the way `VhsProcessor`'s is.
 */
export class EchoTrailProcessor extends ProcessorModule {
  readonly name = 'echoTrail';

  private history: OffscreenCanvas | null = null;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.5;
    if (intensity <= 0) {
      output.drawImage(input, 0, 0, width, height);
      return;
    }

    const isFresh = !this.history || this.history.width !== width || this.history.height !== height;
    if (isFresh) {
      this.history = new OffscreenCanvas(width, height);
    }
    const hctx = this.history!.getContext('2d')!;

    if (isFresh) {
      hctx.drawImage(input, 0, 0, width, height);
    } else {
      // Higher intensity -> less erased per frame -> longer trail. Kept well short of 0 so the
      // trail always eventually clears instead of accumulating into a permanent smear.
      const fadeAmount = 1 - Math.min(0.93, 0.2 + intensity * 0.75);
      hctx.globalCompositeOperation = 'destination-out';
      hctx.globalAlpha = fadeAmount;
      hctx.fillStyle = '#000000';
      hctx.fillRect(0, 0, width, height);

      hctx.globalCompositeOperation = 'lighten';
      hctx.globalAlpha = 1;
      hctx.drawImage(input, 0, 0, width, height);
    }

    output.drawImage(this.history as unknown as CanvasImageSource, 0, 0, width, height);
  }

  dispose(): void {
    this.history = null;
  }
}
