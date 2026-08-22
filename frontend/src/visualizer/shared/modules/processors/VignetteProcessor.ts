import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/** Built-in ("Встроенные") plugin processor — radial darkening toward the edges. Stateless, purely
 * a per-frame gradient fill sized off the real `width`/`height` passed in. */
export class VignetteProcessor extends ProcessorModule {
  readonly name = 'vignette';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? Math.max(0, Math.min(1, params.intensity)) : 0.6;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    const cx = width / 2, cy = height / 2;
    const outerR = Math.hypot(cx, cy);
    const innerR = outerR * (1 - intensity * 0.88);
    const gradient = output.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(0,0,0,${intensity})`);

    output.save();
    output.fillStyle = gradient;
    output.fillRect(0, 0, width, height);
    output.restore();
  }
}
