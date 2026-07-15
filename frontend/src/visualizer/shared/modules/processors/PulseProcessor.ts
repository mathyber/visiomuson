import { TransformProcessorModule, type ResolvedModuleParams } from '../types.js';
import { computePulseScale } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `computePulseScale` (`../../renderUtils.ts`) plus the center-scale-center
 * transform, which today is the same three lines copy-pasted at three call sites in both render
 * paths (generic pulse, the needsPulseCrop precomposite, and pulseAfterWarp) — deduped here, no
 * behavior change. Only covers the *generic* pulse path; image/text/shape's "builtin" pulse
 * handling and the needsPulseCrop fused precomposite stay inline in the orchestration code for
 * now (see migration plan phase 1 note — those interactions are Phase 6's design problem, not
 * this extract-method pass's).
 */
export class PulseProcessor extends TransformProcessorModule {
  readonly name = 'pulse';

  apply(
    ctx: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? params.intensity : 0.3;
    const enabled = params?.enabled !== false;
    const scale = computePulseScale(data, intensity, enabled);
    if (scale === 1) return;
    ctx.translate(width / 2, height / 2);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);
  }
}
