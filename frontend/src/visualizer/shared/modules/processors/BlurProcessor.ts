import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { generatorResScale } from '../../renderUtils.js';
import { createOffscreenCanvas, type CanvasLike } from '../../canvasFactory.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-in/buffer-out Gaussian blur — the blur half of the old combined `PostFxProcessor` (split
 * out so blur and color grade become independently reorderable/bypassable steps, see
 * `LAYER_PROCESSOR_TYPES`'s doc comment in `../types.ts`). `ColorGradeProcessor` is the other half.
 *
 * `ctx.filter = 'blur()'` treats everything outside the drawn image as transparent, so blurring
 * `input` directly at its own size fades its edges toward transparent (looks like a vignette).
 * Fixed with the standard canvas-2D edge-extend trick: draw `input` into a scratch canvas padded by
 * the blur radius, with the padding filled by stretching `input`'s own border pixels (not left
 * transparent), blur that whole padded canvas, then crop the middle back out at the original size.
 * The crop discards the outer `pad` ring, where the *padded* canvas's own hard edge still bleeds
 * transparency — but that ring is entirely outside the region we keep.
 *
 * `blurPx` is authored "as if always at 1080p" and scaled by `generatorResScale(width, height)`
 * before being handed to `ctx.filter`. Unlike a generator's `draw()`, a processor's `width`/
 * `height` are the REAL buffer pixels (no `ctx.scale(resScale)` chokepoint wraps the processor
 * chain — see CLAUDE.md's resScale note), and `blur(Npx)`'s sigma is in device pixels, so a raw
 * `blurPx` made the same setting look far stronger at 720p than at 4K and shifted the picture
 * whenever the project's export resolution changed. Every other built-in processor already sizes
 * itself off fractions of `width`/`height` (e.g. `CrtProcessor`'s `height / 400`,
 * `PixelateProcessor`'s aspect-derived grid), so blur was the only resolution-dependent one.
 * `layerScaleUp` buffers get a proportionally larger sigma for free and stay visually identical
 * after their downscale back to LW×lh.
 */
export class BlurProcessor extends ProcessorModule {
  readonly name = 'blur';

  private scaled: CanvasLike | null = null;
  private scaledW = 0;
  private scaledH = 0;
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
    const blurPx1080 = typeof params?.blurPx === 'number' ? Math.max(0, Math.min(64, params.blurPx)) : 0;
    // Logical (1080p-equivalent) setting -> real device-pixel sigma for this buffer.
    const blurPx = blurPx1080 * generatorResScale(width, height);
    if (blurPx <= 0.001) {
      output.drawImage(input, 0, 0, width, height);
      return;
    }

    // `drawEdgeExtended` below assumes its source is already exactly `width`×`height` — true for
    // every real chain buffer, but not for the "Прочее…" picker's live preview (an arbitrarily
    // sized demo photo, `AddProcessorLibraryModal.tsx`'s `BuiltinPreviewRenderer`) — scale into an
    // intermediate first so the assumption always holds regardless of caller.
    if (!this.scaled || this.scaledW !== width || this.scaledH !== height) {
      this.scaled = createOffscreenCanvas(width, height);
      this.scaledW = width;
      this.scaledH = height;
    }
    const scaledCtx: Ctx2D = this.scaled!.getContext('2d');
    scaledCtx.clearRect(0, 0, width, height);
    scaledCtx.drawImage(input, 0, 0, width, height);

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
    drawEdgeExtended(paddedCtx, this.scaled as unknown as CanvasImageSource, width, height, pad);
    paddedCtx.restore();

    blurredCtx.save();
    blurredCtx.clearRect(0, 0, pw, ph);
    blurredCtx.filter = `blur(${blurPx.toFixed(3)}px)`;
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
