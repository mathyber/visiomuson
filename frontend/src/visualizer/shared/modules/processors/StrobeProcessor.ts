import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Built-in ("Встроенные") plugin processor — a hard flash toward white on every beat/onset, club-
 * strobe style. Deliberately has no persisted decay state of its own (unlike a real strobe light):
 * it reads `data.onsetStrength` directly, which the audio analysis already decays frame to frame,
 * so the flash still reads as a quick pulse rather than a hold, while staying a pure function of
 * the current frame's audio data (reproducible under a seek, like `GlitchProcessor`). `color` sets
 * the flash tint (white by default); composited with `lighten` either way, so a non-white flash
 * still only ever brightens the picture toward that color, never darkens it.
 */
export class StrobeProcessor extends ProcessorModule {
  readonly name = 'strobe';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.7;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0 || !data) return;

    const crossing = resolveCrossings(data, (params?.crossingSources as number[] | undefined) ?? []);
    const punch = clamp01(Math.max(data.onsetStrength || 0, crossing.active ? crossing.level : 0));
    const flashAlpha = punch * intensity;
    if (flashAlpha < 0.02) return;
    const color = typeof params?.color === 'string' ? params.color : '#ffffff';

    output.save();
    output.globalCompositeOperation = 'lighten';
    output.globalAlpha = flashAlpha;
    output.fillStyle = color;
    output.fillRect(0, 0, width, height);
    output.restore();
  }
}
