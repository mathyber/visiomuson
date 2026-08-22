import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const BLAST_STEPS = 7;

/**
 * Built-in ("Встроенные") plugin processor — a radial zoom-blur burst that flares out on a beat,
 * like a camera punching in fast. Approximated (no real per-pixel radial blur) by stacking several
 * progressively larger, progressively fainter copies of the input on top of the sharp base image
 * via `lighten` — same "cheap streak from a handful of scaled copies" trick as a real-time bloom.
 * Silent between hits: with no `data`/no crossing, `reactive` collapses to 0 and only the crisp
 * base frame shows.
 */
export class ZoomBlastProcessor extends ProcessorModule {
  readonly name = 'zoomBlast';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.6;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    const crossing = data ? resolveCrossings(data, (params?.crossingSources as number[] | undefined) ?? []) : { active: false, level: 0 };
    const energy = data
      ? clamp01(Math.max(data.energy || 0, data.energySmoothed || 0, data.onsetStrength || 0, crossing.level || 0))
      : 0;
    const reactive = clamp01(intensity * (energy * 0.9 + (crossing.active ? 0.5 : 0)));
    if (reactive < 0.02) return;

    const cx = width / 2, cy = height / 2;
    const maxScaleDelta = reactive * 0.22;

    output.save();
    output.globalCompositeOperation = 'lighten';
    for (let i = 1; i <= BLAST_STEPS; i++) {
      const t = i / BLAST_STEPS;
      const s = 1 + maxScaleDelta * t;
      output.globalAlpha = reactive * (1 - t) * 0.55;
      output.save();
      output.translate(cx, cy);
      output.scale(s, s);
      output.translate(-cx, -cy);
      output.drawImage(input, 0, 0, width, height);
      output.restore();
    }
    output.restore();
  }
}
