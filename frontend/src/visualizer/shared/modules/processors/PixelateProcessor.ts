import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// At intensity 0 the image is still crisp (a lot of blocks across); at 1 it's a chunky mosaic.
// Expressed as a block *count* (not a raw pixel size) so the look stays consistent across export
// resolutions — `width` is real device pixels here (unlike a generator's logical draw() width), so
// a fixed pixel block size would look proportionally finer at 4K than at 720p.
const MIN_BLOCKS_ACROSS = 6;
const MAX_BLOCKS_ACROSS = 220;

/**
 * Built-in ("Встроенные") plugin processor — classic block mosaic. Cheap: downscale the input onto
 * a tiny offscreen canvas (one `drawImage` per frame, letting the browser's own downscale filter
 * average each block), then blow it back up onto `output` with smoothing off so each source pixel
 * reads as a crisp square instead of a blurred one. No per-pixel JS loop needed either way.
 */
export class PixelateProcessor extends ProcessorModule {
  readonly name = 'pixelate';

  private smallCanvas: OffscreenCanvas | null = null;
  private smallW = 0;
  private smallH = 0;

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
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    const blocksAcross = Math.round(MAX_BLOCKS_ACROSS - (MAX_BLOCKS_ACROSS - MIN_BLOCKS_ACROSS) * intensity);
    const aspect = width / Math.max(1, height);
    const sw = Math.max(1, blocksAcross);
    const sh = Math.max(1, Math.round(blocksAcross / aspect));

    if (!this.smallCanvas || this.smallW !== sw || this.smallH !== sh) {
      this.smallCanvas = new OffscreenCanvas(sw, sh);
      this.smallW = sw;
      this.smallH = sh;
    }
    const sctx = this.smallCanvas.getContext('2d')!;
    sctx.clearRect(0, 0, sw, sh);
    sctx.drawImage(input, 0, 0, sw, sh);

    output.save();
    (output as unknown as { imageSmoothingEnabled: boolean }).imageSmoothingEnabled = false;
    output.drawImage(this.smallCanvas as unknown as CanvasImageSource, 0, 0, width, height);
    output.restore();
  }

  dispose(): void {
    this.smallCanvas = null;
  }
}
