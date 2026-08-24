import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 94, g: 231, b: 255 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// Edge detection runs on a downscaled copy (same reasoning as `PixelateProcessor`'s downscale
// trick) so the convolution below is a few thousand pixels instead of a full-resolution pass, and
// so the resulting edge lines read as a soft glow rather than a razor-thin outline once stretched
// back up to `output`'s real size with smoothing on.
const EDGE_SAMPLE_TARGET = 360;

function sampleDims(width: number, height: number): { w: number; h: number } {
  const aspect = width / Math.max(1, height);
  return aspect >= 1
    ? { w: EDGE_SAMPLE_TARGET, h: Math.max(1, Math.round(EDGE_SAMPLE_TARGET / aspect)) }
    : { w: Math.max(1, Math.round(EDGE_SAMPLE_TARGET * aspect)), h: EDGE_SAMPLE_TARGET };
}

/**
 * Built-in ("Встроенные") plugin processor — a dark base (opacity set by `bgOpacity`, 0 by default
 * so a transparent input layer stays transparent) with glowing outlines along its edges, like a
 * neon-sign tracing of the picture. Edge strength is a simple central-difference gradient of
 * luminance (not a full Sobel kernel - cheap and looks fine once blurred back up by the
 * upscale), colored via the layer's own palette when one is set.
 */
export class NeonEdgeProcessor extends ProcessorModule {
  readonly name = 'neonEdge';

  private sampleCanvas: OffscreenCanvas | null = null;
  private edgeCanvas: OffscreenCanvas | null = null;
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
    const palette = Array.isArray(params?.palette) ? (params.palette as string[]) : [];
    const glowRgb = hexToRgb(palette[0] ?? '#5ee7ff');
    const bgOpacity = typeof params?.bgOpacity === 'number' ? clamp01(params.bgOpacity) : 0;

    const { w: sw, h: sh } = sampleDims(width, height);
    if (!this.sampleCanvas || this.sampleW !== sw || this.sampleH !== sh) {
      this.sampleCanvas = new OffscreenCanvas(sw, sh);
      this.edgeCanvas = new OffscreenCanvas(sw, sh);
      this.sampleW = sw;
      this.sampleH = sh;
    }
    const sctx = this.sampleCanvas!.getContext('2d', { willReadFrequently: true })!;
    sctx.clearRect(0, 0, sw, sh);
    sctx.drawImage(input, 0, 0, sw, sh);
    const src = sctx.getImageData(0, 0, sw, sh);
    const srcData = src.data;

    const luminance = new Float32Array(sw * sh);
    for (let i = 0, p = 0; i < srcData.length; i += 4, p++) {
      luminance[p] = (0.299 * srcData[i] + 0.587 * srcData[i + 1] + 0.114 * srcData[i + 2]) / 255;
    }

    const ectx = this.edgeCanvas!.getContext('2d')!;
    const edgeImg = ectx.createImageData(sw, sh);
    const edgeData = edgeImg.data;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const p = y * sw + x;
        const right = x < sw - 1 ? luminance[p + 1] : luminance[p];
        const down = y < sh - 1 ? luminance[p + sw] : luminance[p];
        const grad = Math.abs(luminance[p] - right) + Math.abs(luminance[p] - down);
        const v = Math.max(0, Math.min(255, grad * 255 * 2.2));
        const o = p * 4;
        edgeData[o] = glowRgb.r;
        edgeData[o + 1] = glowRgb.g;
        edgeData[o + 2] = glowRgb.b;
        edgeData[o + 3] = v;
      }
    }
    ectx.putImageData(edgeImg, 0, 0);

    output.save();
    if (bgOpacity > 0) {
      output.fillStyle = `rgba(5, 5, 10, ${bgOpacity})`;
      output.fillRect(0, 0, width, height);
    }
    output.globalAlpha = 1 - intensity * 0.45;
    output.drawImage(input, 0, 0, width, height);
    output.restore();

    output.save();
    output.globalCompositeOperation = 'screen';
    output.globalAlpha = Math.min(1, intensity * 1.3);
    output.drawImage(this.edgeCanvas as unknown as CanvasImageSource, 0, 0, width, height);
    output.restore();
  }

  dispose(): void {
    this.sampleCanvas = null;
    this.edgeCanvas = null;
  }
}
