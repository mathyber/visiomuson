import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';

/**
 * Built-in ("Встроенные") plugin processor — camera-shake jitter on beat hits. Ported from a
 * user-saved AI effect that drew one fixed uploaded cover image at a beat-jittered offset; here the
 * same offset math applies to the layer's already-rendered buffer (`input`) instead of one baked-in
 * image param, so it works on any layer, not just an image.
 */
export class ShakeProcessor extends ProcessorModule {
  readonly name = 'shake';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const strength = typeof params?.strength === 'number' ? params.strength : 2.4;
    const crossing = data ? resolveCrossings(data, (params?.crossingSources as number[] | undefined) ?? []) : { active: false, level: 0 };
    if (strength <= 0 || !crossing.active) {
      output.drawImage(input, 0, 0, width, height);
      return;
    }
    const level = Math.max(0, Math.min(1, crossing.level || 0));
    const impact = 0.65 + level * 0.35;
    const tick = Math.floor(timeSec * 60);
    const distance = Math.min(width, height) * 0.0015 * impact * strength;
    const jitterX = distance * (tick % 2 === 0 ? -1 : 1);
    const jitterY = distance * 0.65 * (Math.floor(tick / 2) % 2 === 0 ? -1 : 1);
    output.drawImage(input, jitterX, jitterY, width, height);
  }
}
