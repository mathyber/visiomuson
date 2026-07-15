import { TransformProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around the generic crop-rect clip (`hasCrop && !needsPulseCrop` branch in both
 * render paths) — a plain fractional-edge clip rect, no math duplicated beyond what was already
 * inline. Does NOT cover the `needsPulseCrop` fused crop+pulse precomposite path (image/text
 * layers combining crop with pulse) — that stays inline, see `PulseProcessor`'s note.
 */
export class CropProcessor extends TransformProcessorModule {
  readonly name = 'crop';

  apply(
    ctx: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const left = typeof params?.left === 'number' ? params.left : 0;
    const right = typeof params?.right === 'number' ? params.right : 0;
    const top = typeof params?.top === 'number' ? params.top : 0;
    const bottom = typeof params?.bottom === 'number' ? params.bottom : 0;
    if (left <= 0 && right <= 0 && top <= 0 && bottom <= 0) return;
    ctx.beginPath();
    ctx.rect(left * width, top * height, (1 - left - right) * width, (1 - top - bottom) * height);
    ctx.clip();
  }
}
