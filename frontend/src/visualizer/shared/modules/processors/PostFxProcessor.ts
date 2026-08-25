import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { buildLayerPostFxFilter, getLayerPostFxBlurPx, type LayerPostFxData } from '../../renderUtils.js';
import { createOffscreenCanvas, type CanvasLike } from '../../canvasFactory.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `buildLayerPostFxFilter` (`../../renderUtils.ts`). Draws `input` into
 * `output` with the CSS-style blur/brightness filter applied — always draws (even with no filter),
 * unlike the pre-phase-6 version, since it's now one interchangeable step in `Layer.processors[]`
 * rather than a special always-last stage. Opacity/blendMode moved out to the single "composite
 * the finished chain onto the working canvas" step every layer goes through (phase 6) — no longer
 * this processor's job specifically.
 *
 * A `BUILTIN_PROCESSOR_REGISTRY` 'plugin' kind now (folded out of the fixed post-stack — see
 * `LAYER_PROCESSOR_TYPES`'s doc comment in `../types.ts`), so `params` arrives flat (`blurPx`/
 * `brightness`/... directly, from `PluginProcessorInstance.params`) rather than nested under a
 * `postFx` key the way the old fixed-step call sites passed it — reshaped into `LayerPostFxData`'s
 * nested shape below since `buildLayerPostFxFilter`/`getLayerPostFxBlurPx` still take that shape.
 *
 * Blur needs extra care: `ctx.filter = 'blur()'` treats everything outside the drawn image as
 * transparent, so blurring `input` directly at its own size fades its edges toward transparent
 * (looks like a vignette). Fixed with the standard canvas-2D edge-extend trick: draw `input` into
 * a scratch canvas padded by the blur radius, with the padding filled by stretching `input`'s own
 * border pixels (not left transparent), blur that whole padded canvas, then crop the middle back
 * out at the original size. The crop discards the outer `pad` ring, where the *padded* canvas's
 * own hard edge still bleeds transparency — but that ring is entirely outside the region we keep.
 */
export class PostFxProcessor extends ProcessorModule {
  readonly name = 'postFx';

  private padded: CanvasLike | null = null;
  private blurred: CanvasLike | null = null;
  private padW = 0;
  private padH = 0;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const postFx = params as unknown as LayerPostFxData['postFx'] | undefined;
    const filter = buildLayerPostFxFilter({ postFx });
    if (!filter) {
      output.drawImage(input, 0, 0);
      return;
    }

    const blurPx = getLayerPostFxBlurPx({ postFx });
    if (blurPx <= 0) {
      output.save();
      output.filter = filter;
      output.drawImage(input, 0, 0);
      output.filter = 'none';
      output.restore();
      return;
    }

    // CSS `blur(Npx)` uses N directly as the Gaussian's standard deviation (sigma), not a radius —
    // per spec/Blink's implementation. The kernel's meaningful support extends ~3 sigma, so padding
    // by exactly blurPx (1 sigma) still let the *padded* canvas's own hard edge bleed transparency
    // back in at the true edge. 3x covers >99.7% of the Gaussian's mass.
    const pad = Math.ceil(blurPx * 3);
    const pw = width + pad * 2;
    const ph = height + pad * 2;
    if (!this.padded || this.padW !== pw || this.padH !== ph) {
      this.padded = createOffscreenCanvas(pw, ph);
      this.blurred = createOffscreenCanvas(pw, ph);
      this.padW = pw;
      this.padH = ph;
    }
    const paddedCtx: Ctx2D = this.padded!.getContext('2d');
    const blurredCtx: Ctx2D = this.blurred!.getContext('2d');

    paddedCtx.save();
    paddedCtx.clearRect(0, 0, pw, ph);
    drawEdgeExtended(paddedCtx, input, width, height, pad);
    paddedCtx.restore();

    blurredCtx.save();
    blurredCtx.clearRect(0, 0, pw, ph);
    blurredCtx.filter = filter;
    blurredCtx.drawImage(this.padded, 0, 0);
    blurredCtx.filter = 'none';
    blurredCtx.restore();

    output.save();
    output.filter = 'none';
    output.drawImage(this.blurred, pad, pad, width, height, 0, 0, width, height);
    output.restore();
  }
}

/** Fills a `pad`-px border around `input` (drawn at its natural `w`×`h` in the center) by
 * stretching `input`'s own 1px edge strips/corner pixels outward — canvas-2D's version of
 * WebGL's CLAMP_TO_EDGE, so a subsequent blur samples real (repeated) pixels instead of
 * transparency near the true edges. The 9 regions (center + 4 edges + 4 corners) exactly tile
 * the padded canvas with no gaps or overlaps. */
function drawEdgeExtended(ctx: Ctx2D, input: CanvasImageSource, w: number, h: number, pad: number): void {
  ctx.drawImage(input, 0, 0, w, h, pad, pad, w, h);
  ctx.drawImage(input, 0, 0, w, 1, pad, 0, w, pad);
  ctx.drawImage(input, 0, h - 1, w, 1, pad, pad + h, w, pad);
  ctx.drawImage(input, 0, 0, 1, h, 0, pad, pad, h);
  ctx.drawImage(input, w - 1, 0, 1, h, pad + w, pad, pad, h);
  ctx.drawImage(input, 0, 0, 1, 1, 0, 0, pad, pad);
  ctx.drawImage(input, w - 1, 0, 1, 1, pad + w, 0, pad, pad);
  ctx.drawImage(input, 0, h - 1, 1, 1, 0, pad + h, pad, pad);
  ctx.drawImage(input, w - 1, h - 1, 1, 1, pad + w, pad + h, pad, pad);
}
