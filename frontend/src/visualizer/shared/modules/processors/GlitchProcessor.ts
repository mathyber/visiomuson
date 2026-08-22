import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Same GLSL-style `sin(x)*43758.5453` hash the sandboxed script used — cheap, deterministic,
 * repeatable "random-looking" value per input so a band's layout reproduces identically for the
 * same (band index, time). */
function hash(seed: number): number {
  const x = Math.sin(seed) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Built-in ("Встроенные") plugin processor — audio-reactive band-tear with a palette-tinted screen
 * fringe. Ported 1:1 from a user-authored `aiCustom` processor (an LLM-generated `process()` script
 * run through the in-app AI-effect generator, see `AiCustomProcessor.ts`) that the user preferred
 * over the original hand-written version — same per-band hash-driven layout/offset math and the
 * same energy/crossing reactivity, just compiled in directly instead of running through the QuickJS
 * sandbox, so it needs no `source` string or compile step.
 *
 * Genuinely audio-reactive (unlike `VhsProcessor`/`VignetteProcessor`): every plugin-processor
 * instance — built-in or `aiCustom` alike — already receives `palette` and `crossingSources` in its
 * resolved params regardless of kind (`VisualizerEngine.ts`'s `runProcessorStep` passes both
 * unconditionally), so this reads them the same way `AiCustomProcessor.runFrame` does via
 * `resolveCrossings`.
 */
export class GlitchProcessor extends ProcessorModule {
  readonly name = 'glitch';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.41;
    const bandCount = Math.max(1, Math.min(32, Math.round(typeof params?.bands === 'number' ? params.bands : 17)));
    const palette = Array.isArray(params?.palette) ? (params.palette as string[]) : [];

    output.save();
    output.globalAlpha = 1;
    output.globalCompositeOperation = 'source-over';
    output.drawImage(input, 0, 0, width, height);

    if (intensity <= 0) {
      output.restore();
      return;
    }

    const crossing = data ? resolveCrossings(data, (params?.crossingSources as number[] | undefined) ?? []) : { active: false, level: 0 };
    const energy = data
      ? clamp01(Math.max(data.energy || 0, data.energySmoothed || 0, data.onsetStrength || 0, crossing.level || 0))
      : 0;
    const reactive = Math.min(1, intensity * (0.72 + energy * 0.9 + (crossing.active ? 0.35 : 0)));

    for (let i = 0; i < bandCount; i++) {
      const seed = hash(i * 91.731 + timeSec * (2.1 + energy * 5.4));
      const seed2 = hash(i * 37.217 + timeSec * 3.7 + 8.3);
      const y = (i * height) / bandCount;
      const bandHeight = (height / bandCount) * (0.45 + seed2 * 0.8);
      const direction = seed > 0.5 ? 1 : -1;
      const horizontalOffset = direction * width * reactive * (0.015 + seed * 0.19);
      const verticalOffset = Math.sin(timeSec * (1.8 + seed * 4.5) + i * 1.73) * height * reactive * (0.012 + seed2 * 0.11);

      if (seed < reactive * 0.92) {
        output.save();
        output.beginPath();
        output.rect(0, y, width, bandHeight);
        output.clip();
        output.globalAlpha = 0.82;
        output.globalCompositeOperation = 'source-over';
        output.translate(horizontalOffset, verticalOffset);
        output.drawImage(input, 0, 0, width, height);
        output.restore();
      }

      if (palette.length > 0 && seed2 < reactive * 0.8) {
        output.save();
        output.globalCompositeOperation = 'screen';
        output.globalAlpha = 0.08 + reactive * 0.2;
        output.fillStyle = palette[i % palette.length];
        output.fillRect(0, y + verticalOffset, width, bandHeight * (0.25 + seed * 0.65));
        output.restore();
      }
    }

    output.restore();
  }
}
