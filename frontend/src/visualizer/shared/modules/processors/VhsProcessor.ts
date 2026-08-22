import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Built-in ("Встроенные") plugin processor — scanlines + a slow-drifting bright roll line, the
 * classic "VHS tape" look. Stateless (no per-instance buffers needed), unlike `GlitchProcessor`.
 * Scanline spacing is computed relative to the real `height` passed in (not a bare pixel literal —
 * see `GlitchProcessor.ts`'s doc comment on why processors can't rely on generator-side resScale
 * normalization).
 */
export class VhsProcessor extends ProcessorModule {
  readonly name = 'vhs';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? Math.max(0, Math.min(1, params.intensity)) : 0.5;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    output.save();
    output.globalAlpha = 0.25 * intensity;
    output.fillStyle = '#000000';
    const lineSpacing = Math.max(2, height / 240);
    for (let y = 0; y < height; y += lineSpacing * 2) {
      output.fillRect(0, y, width, lineSpacing);
    }

    output.globalAlpha = 0.15 * intensity;
    output.fillStyle = '#ffffff';
    const rollY = ((Math.sin(timeSec * 0.6) * 0.5 + 0.5) * height) | 0;
    output.fillRect(0, rollY, width, Math.max(1, height * 0.01));
    output.restore();
  }
}
