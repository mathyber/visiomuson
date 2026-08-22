import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Built-in ("Встроенные") plugin processor — color quantization: each channel snaps to one of N
 * evenly-spaced levels, giving the flat color bands/poster-print look. Unlike every other built-in
 * here, this genuinely needs per-pixel access (not expressible via composite-mode tricks or a
 * downscale/upscale trick like `PixelateProcessor`), so it draws into its own real
 * `OffscreenCanvasRenderingContext2D` (not the `Ctx2D`-typed `output`, which has no
 * getImageData/putImageData — see canvas.ts's doc comment) and mutates the pixel buffer directly.
 */
export class PosterizeProcessor extends ProcessorModule {
  readonly name = 'posterize';

  private workCanvas: OffscreenCanvas | null = null;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const rawLevels = typeof params?.levels === 'number' ? params.levels : 4;
    const levels = Math.max(2, Math.min(16, Math.round(rawLevels)));

    if (!this.workCanvas || this.workCanvas.width !== width || this.workCanvas.height !== height) {
      this.workCanvas = new OffscreenCanvas(width, height);
    }
    const wctx = this.workCanvas.getContext('2d', { willReadFrequently: true })!;
    wctx.clearRect(0, 0, width, height);
    wctx.drawImage(input, 0, 0, width, height);

    const step = 255 / (levels - 1);
    const imageData = wctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.round(Math.round(data[i] / step) * step);
      data[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
      data[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
    }
    wctx.putImageData(imageData, 0, 0);

    output.drawImage(this.workCanvas as unknown as CanvasImageSource, 0, 0, width, height);
  }

  dispose(): void {
    this.workCanvas = null;
  }
}
