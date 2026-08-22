import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Built-in ("Встроенные") plugin processor — RGB channel split that grows toward the edges, unlike
 * `VhsProcessor`'s flat frame-wide bleed. Approximated with the classic canvas trick: isolate each
 * channel via `globalCompositeOperation: 'source-in'` onto a solid tint, then composite the red
 * channel drawn slightly *larger* (scaled up around center) and the blue channel slightly
 * *smaller* than the green/base layer — since the offset from center grows with scale delta, the
 * fringe naturally reads as radial (worst at the corners) without a per-pixel displacement pass.
 * Audio-reactive like `GlitchProcessor` (a lens artifact that visibly "kicks" on a hit reads better
 * than a constant one for a music visualizer), unlike `VhsProcessor`/`VignetteProcessor`.
 */
export class ChromaticAberrationProcessor extends ProcessorModule {
  readonly name = 'chromaticAberration';

  private tintCanvas: OffscreenCanvas | null = null;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.4;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    const crossing = data ? resolveCrossings(data, (params?.crossingSources as number[] | undefined) ?? []) : { active: false, level: 0 };
    const energy = data
      ? clamp01(Math.max(data.energy || 0, data.energySmoothed || 0, data.onsetStrength || 0, crossing.level || 0))
      : 0;
    const reactive = clamp01(intensity * (0.55 + energy * 0.7 + (crossing.active ? 0.3 : 0)));
    if (reactive <= 0) return;

    if (!this.tintCanvas || this.tintCanvas.width !== width || this.tintCanvas.height !== height) {
      this.tintCanvas = new OffscreenCanvas(width, height);
    }
    const tctx = this.tintCanvas.getContext('2d')!;
    const cx = width / 2, cy = height / 2;
    const scaleDelta = reactive * 0.045;

    output.save();
    output.globalCompositeOperation = 'screen';
    output.globalAlpha = 0.35 + reactive * 0.35;

    tctx.clearRect(0, 0, width, height);
    tctx.save();
    tctx.translate(cx, cy);
    tctx.scale(1 + scaleDelta, 1 + scaleDelta);
    tctx.translate(-cx, -cy);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, 0, 0, width, height);
    tctx.restore();
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(255,20,40,0.85)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);

    tctx.clearRect(0, 0, width, height);
    tctx.save();
    tctx.translate(cx, cy);
    tctx.scale(1 - scaleDelta, 1 - scaleDelta);
    tctx.translate(-cx, -cy);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, 0, 0, width, height);
    tctx.restore();
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(20,220,255,0.85)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);

    output.restore();
  }

  dispose(): void {
    this.tintCanvas = null;
  }
}
