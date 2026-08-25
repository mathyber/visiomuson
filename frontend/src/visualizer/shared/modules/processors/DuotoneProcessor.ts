import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Built-in ("Встроенные") plugin processor — two-color recolor: shadows tint toward `shadowColor`,
 * highlights toward `highlightColor`. These are the processor's own explicit color-picker fields
 * (not read from the layer/project palette, which was the first version's mistake — the user
 * couldn't see or change what color it was actually using). No per-pixel loop needed — the classic
 * canvas duotone trick composes it from existing blend modes: desaturate via
 * `ctx.filter = 'grayscale(1)'` (`Ctx2D.filter` is a real CSS filter string, same mechanism
 * `ColorGradeProcessor`-equivalent code elsewhere uses), then `multiply` the shadow color over it
 * (darkens everything toward that color, strongest in the shadows) and `screen` the highlight
 * color on top (brightens toward that color, strongest in the highlights). `intensity` cross-fades
 * between the original picture and the full duotone result.
 */
export class DuotoneProcessor extends ProcessorModule {
  readonly name = 'duotone';

  private grayCanvas: OffscreenCanvas | null = null;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.75;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    const shadowColor = typeof params?.shadowColor === 'string' ? params.shadowColor : '#1a0b2e';
    const highlightColor = typeof params?.highlightColor === 'string' ? params.highlightColor : '#ffd166';

    if (!this.grayCanvas || this.grayCanvas.width !== width || this.grayCanvas.height !== height) {
      this.grayCanvas = new OffscreenCanvas(width, height);
    }
    const gctx = this.grayCanvas.getContext('2d')!;
    gctx.clearRect(0, 0, width, height);
    gctx.filter = 'grayscale(1)';
    gctx.drawImage(input, 0, 0, width, height);
    gctx.filter = 'none';
    gctx.globalCompositeOperation = 'multiply';
    gctx.fillStyle = shadowColor;
    gctx.fillRect(0, 0, width, height);
    gctx.globalCompositeOperation = 'screen';
    gctx.fillStyle = highlightColor;
    gctx.fillRect(0, 0, width, height);

    output.save();
    output.globalAlpha = intensity;
    output.drawImage(this.grayCanvas as unknown as CanvasImageSource, 0, 0, width, height);
    output.restore();
  }

  dispose(): void {
    this.grayCanvas = null;
  }
}
