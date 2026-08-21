import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

/** Hue (0-360) of a hex color; grayscale (no chroma) reports 0. */
function hexToHue(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/** Shortest signed angular distance from `from` to `to`, in degrees. */
function hueDelta(from: number, to: number): number {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Walks the palette's own hues around the color wheel as `positionFrac` goes 0..1, wrapping
 * back to the start — same role the raw `hue = (base + offset) % 360` sweep used to play,
 * except the anchor hues now come from the palette instead of being made up. */
function paletteHueAt(hues: number[], positionFrac: number): number {
  if (hues.length === 0) return ((positionFrac % 1) + 1) % 1 * 360;
  if (hues.length === 1) return hues[0];
  const scaled = (((positionFrac % 1) + 1) % 1) * hues.length;
  const i0 = Math.floor(scaled) % hues.length;
  const i1 = (i0 + 1) % hues.length;
  const frac = scaled - Math.floor(scaled);
  return (hues[i0] + hueDelta(hues[i0], hues[i1]) * frac + 360) % 360;
}

export class LaserSunburstEffect extends BaseEffect {
  readonly name = 'Laser Sunburst';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const laserCount = Math.max(1, Math.floor(typeof params.laserCount === 'number' ? params.laserCount : 30));

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    const centerX = width / 2;
    const centerY = height / 2;
    const maxLength = Math.min(width, height) * 0.45;
    const resScale = Math.min(width, height) / 1080;
    const baseHue = (time * 60) % 360;
    const paletteHues = palette.map(hexToHue);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < laserCount; i++) {
      const angle = (i / laserCount) * Math.PI * 2 + time * 0.5;
      const bassIntensity = (data.bass || 0) * 1.5;
      const length = maxLength * (0.7 + 0.3 * bassIntensity * Math.sin(time * 5 + i));
      const xEnd = centerX + Math.cos(angle) * length;
      const yEnd = centerY + Math.sin(angle) * length;

      const gradient = ctx.createLinearGradient(centerX, centerY, xEnd, yEnd);
      const hue = paletteHueAt(paletteHues, (baseHue + (360 / laserCount) * i) / 360);
      gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.8)`);
      gradient.addColorStop(0.5, `hsla(${hue}, 100%, 50%, 0.4)`);
      gradient.addColorStop(1, `hsla(${hue}, 100%, 40%, 0)`);

      ctx.strokeStyle = gradient;
      ctx.lineWidth = (2 + 2 * bassIntensity) * resScale;
      ctx.shadowColor = `hsla(${hue}, 100%, 70%, 0.6)`;
      ctx.shadowBlur = 12 * bassIntensity * resScale;

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(xEnd, yEnd);
      ctx.stroke();
    }

    // Glowing center circle.
    const glowRadius = (20 + 20 * (data.energySmoothed || 0)) * resScale;
    const glowGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowRadius);
    glowGradient.addColorStop(0, 'rgba(255,255,255,0.8)');
    glowGradient.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.fillStyle = glowGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, glowRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const laserSunburstEffectDefinition = {
  ctor: LaserSunburstEffect,
  icon: '⟡',
  label: { en: 'Laser Sunburst', ru: 'Лазерное сияние' },
  category: 'light',
  fullscreen: true,
  audioBias: { bassBoost: 1.4, trebleBoost: 0.6, speed: 1.0 },
  // 8 hues evenly spaced (45° apart) around the wheel at full saturation — reproduces the old
  // hardcoded `hsl(hue, 100%, ...)` rainbow sweep as closely as a fixed palette can (same
  // defaultPalette as HypnoBurstEffect, which had the identical hardcoded-rainbow situation).
  defaultPalette: ['#ff0000', '#ffbf00', '#80ff00', '#00ff40', '#00ffff', '#0040ff', '#8000ff', '#ff00bf'],
  params: {
    laserCount: {
      type: 'number',
      label: { en: 'Number of Lasers', ru: 'Количество лучей' },
      default: 30,
      min: 3,
      max: 30,
      step: 1,
    },
  },
} satisfies EffectDefinition;
