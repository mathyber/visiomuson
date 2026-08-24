import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Built-in ("Встроенные") plugin processor — a newspaper-print dot screen: the picture is sampled
 * onto a small grid (one `drawImage` downscale, same trick `PixelateProcessor` uses to avoid a
 * per-pixel loop), then each cell is redrawn as a single circle whose radius follows that cell's
 * brightness and whose fill is that cell's own sampled color, over a dark background whose own
 * opacity is `bgOpacity` (1 = solid newspaper-print look, 0 = transparent, dots only). `cells`
 * sets the grid's column count (row count follows the aspect ratio); `intensity` scales how large
 * the brightest cells' dots get, so 0 leaves only faint pinpricks and 1 lets bright cells' dots
 * overlap into solid patches.
 */
export class HalftoneProcessor extends ProcessorModule {
  readonly name = 'halftone';

  private sampleCanvas: OffscreenCanvas | null = null;
  private sampleW = 0;
  private sampleH = 0;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.6;
    if (intensity <= 0) {
      output.drawImage(input, 0, 0, width, height);
      return;
    }
    const bgOpacity = typeof params?.bgOpacity === 'number' ? clamp01(params.bgOpacity) : 1;
    const cellsAcross = Math.max(8, Math.min(160, Math.round(typeof params?.cells === 'number' ? params.cells : 48)));
    const aspect = width / Math.max(1, height);
    const sw = cellsAcross;
    const sh = Math.max(1, Math.round(cellsAcross / aspect));

    if (!this.sampleCanvas || this.sampleW !== sw || this.sampleH !== sh) {
      this.sampleCanvas = new OffscreenCanvas(sw, sh);
      this.sampleW = sw;
      this.sampleH = sh;
    }
    const sctx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;
    sctx.clearRect(0, 0, sw, sh);
    sctx.drawImage(input, 0, 0, sw, sh);
    const sample = sctx.getImageData(0, 0, sw, sh).data;

    const cellW = width / sw;
    const cellH = height / sh;
    const maxRadius = Math.min(cellW, cellH) * 0.62;

    output.save();
    if (bgOpacity > 0) {
      output.fillStyle = `rgba(10, 10, 15, ${bgOpacity})`;
      output.fillRect(0, 0, width, height);
    }

    for (let row = 0; row < sh; row++) {
      for (let col = 0; col < sw; col++) {
        const idx = (row * sw + col) * 4;
        const r = sample[idx], g = sample[idx + 1], b = sample[idx + 2];
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const radius = maxRadius * luminance * intensity;
        if (radius < 0.4) continue;
        const cx = (col + 0.5) * cellW;
        const cy = (row + 0.5) * cellH;
        output.beginPath();
        output.fillStyle = `rgb(${r},${g},${b})`;
        output.arc(cx, cy, radius, 0, Math.PI * 2);
        output.fill();
      }
    }
    output.restore();
  }

  dispose(): void {
    this.sampleCanvas = null;
  }
}
