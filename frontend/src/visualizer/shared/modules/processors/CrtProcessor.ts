import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash(seed: number): number {
  const x = Math.sin(seed) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Built-in ("Встроенные") plugin processor — an old CRT monitor's glass, not a worn tape: dense
 * scanlines, a soft edge falloff (lighter than `VignetteProcessor`'s, meant to stack with it if the
 * user wants both), and a barely-there brightness flicker. Deliberately has none of
 * `VhsProcessor`'s tape-specific damage (no hold wobble, tracking tear, or color bleed) — the two
 * are meant to read as different hardware, not different intensities of the same one. Purely a
 * function of (timeSec, intensity), same reasoning as VHS: a monitor's own artifacts aren't a
 * reaction to the music.
 */
export class CrtProcessor extends ProcessorModule {
  readonly name = 'crt';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.5;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    // Scanlines — denser and thinner than VHS's, closer to a real phosphor mask than a tape defect.
    output.save();
    output.globalAlpha = 0.12 + intensity * 0.3;
    output.fillStyle = '#000000';
    const lineSpacing = Math.max(1, height / 400);
    for (let y = 0; y < height; y += lineSpacing * 2) {
      output.fillRect(0, y, width, lineSpacing);
    }
    output.restore();

    // Soft edge falloff — a light vignette so the tube's glass reads as curved, not just dark.
    const cx = width / 2, cy = height / 2;
    const outerR = Math.hypot(cx, cy);
    const innerR = outerR * (1 - intensity * 0.35);
    const gradient = output.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(0,0,0,${0.1 + intensity * 0.25})`);
    output.save();
    output.fillStyle = gradient;
    output.fillRect(0, 0, width, height);
    output.restore();

    // Brightness flicker — a slow sine plus a small per-tick jitter, kept subtle so it reads as an
    // unstable power supply rather than a strobe.
    const tick = Math.floor(timeSec * 12);
    const flicker = Math.sin(timeSec * 9.1) * 0.02 + (hash(tick * 4.13) - 0.5) * 0.03;
    const flickerAlpha = Math.abs(flicker) * intensity;
    if (flickerAlpha > 0.001) {
      output.save();
      output.globalCompositeOperation = flicker > 0 ? 'lighten' : 'multiply';
      output.fillStyle = flicker > 0 ? '#ffffff' : '#000000';
      output.globalAlpha = flickerAlpha;
      output.fillRect(0, 0, width, height);
      output.restore();
    }
  }
}
