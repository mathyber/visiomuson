import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash(seed: number): number {
  const x = Math.sin(seed) * 43758.5453;
  return x - Math.floor(x);
}

const NOISE_CELL_TARGET = 140;

function noiseDims(width: number, height: number): { w: number; h: number } {
  const aspect = width / Math.max(1, height);
  return aspect >= 1
    ? { w: NOISE_CELL_TARGET, h: Math.max(1, Math.round(NOISE_CELL_TARGET / aspect)) }
    : { w: Math.max(1, Math.round(NOISE_CELL_TARGET * aspect)), h: NOISE_CELL_TARGET };
}

/**
 * Built-in ("Встроенные") plugin processor — old film stock: monochrome grain, a slow exposure
 * flicker, and the occasional thin vertical scratch. Deliberately has none of `VhsProcessor`'s
 * color bleed/tracking-tear/scanlines (those are a *tape* signature) or `CrtProcessor`'s scanlines
 * (a *monitor* signature) — this one is meant to read as print-film damage instead. Purely a
 * function of (timeSec, intensity), same reasoning as the other hardware-artifact processors.
 */
export class FilmGrainProcessor extends ProcessorModule {
  readonly name = 'filmGrain';

  private noiseCanvas: OffscreenCanvas | null = null;
  private noiseW = 0;
  private noiseH = 0;

  private regenNoise(w: number, h: number): void {
    if (!this.noiseCanvas || this.noiseW !== w || this.noiseH !== h) {
      this.noiseCanvas = new OffscreenCanvas(w, h);
      this.noiseW = w;
      this.noiseH = h;
    }
    const nctx = this.noiseCanvas.getContext('2d')!;
    const imageData = nctx.createImageData(w, h);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 256);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    nctx.putImageData(imageData, 0, 0);
  }

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.5;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    // Exposure flicker — a slow drift plus per-tick jitter, brightness only (no color shift).
    const tick = Math.floor(timeSec * 8);
    const flicker = Math.sin(timeSec * 2.3) * 0.03 + (hash(tick * 5.71) - 0.5) * 0.05;
    const flickerAlpha = Math.abs(flicker) * intensity;
    if (flickerAlpha > 0.002) {
      output.save();
      output.globalCompositeOperation = flicker > 0 ? 'lighten' : 'multiply';
      output.fillStyle = flicker > 0 ? '#ffffff' : '#000000';
      output.globalAlpha = flickerAlpha;
      output.fillRect(0, 0, width, height);
      output.restore();
    }

    // Grain — regenerated noise texture, overlaid so it darkens and lightens the picture instead
    // of just washing it out.
    const { w: nw, h: nh } = noiseDims(width, height);
    this.regenNoise(nw, nh);
    output.save();
    (output as unknown as { imageSmoothingEnabled: boolean }).imageSmoothingEnabled = false;
    output.globalCompositeOperation = 'overlay';
    output.globalAlpha = 0.15 + intensity * 0.35;
    output.drawImage(this.noiseCanvas as unknown as CanvasImageSource, 0, 0, width, height);
    output.restore();

    // Occasional vertical scratch — a thin bright line at a hash-picked x, present for a fraction
    // of ticks so it reads as an intermittent print defect, not a permanent stripe.
    const scratchTick = Math.floor(timeSec * 5);
    if (hash(scratchTick * 3.31) < 0.12 + intensity * 0.15) {
      const x = hash(scratchTick * 7.19) * width;
      const w = Math.max(1, width * 0.0012);
      output.save();
      output.globalAlpha = 0.2 + intensity * 0.3;
      output.fillStyle = '#ffffff';
      output.fillRect(x, 0, w, height);
      output.restore();
    }
  }

  dispose(): void {
    this.noiseCanvas = null;
  }
}
