import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
import { resolveCrossings } from '../renderUtils.js';

const MAX_PARTICLES = 180;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic stand-in for Math.random() — same (index, time) always gives the same value, so
 * live preview and offline export render identically, but it still churns chaotically frame to
 * frame (no per-particle smoothing/continuity, matching the original's fully-random look). */
function randSeed(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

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
 * back to the start — same role the raw `hueBase = (...) % 360` sweep used to play, except the
 * anchor hues now come from the palette instead of being made up. */
function paletteHueAt(hues: number[], positionFrac: number): number {
  if (hues.length === 0) return ((positionFrac % 1) + 1) % 1 * 360;
  if (hues.length === 1) return hues[0];
  const scaled = (((positionFrac % 1) + 1) % 1) * hues.length;
  const i0 = Math.floor(scaled) % hues.length;
  const i1 = (i0 + 1) % hues.length;
  const frac = scaled - Math.floor(scaled);
  return (hues[i0] + hueDelta(hues[i0], hues[i1]) * frac + 360) % 360;
}

function hsvToRgb(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  const rr = Math.floor((r + m) * 255);
  const gg = Math.floor((g + m) * 255);
  const bb = Math.floor((b + m) * 255);
  return `rgb(${rr},${gg},${bb})`;
}

export class BeatExplosionEffect extends BaseEffect {
  readonly name = 'Beat Explosion';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const baseX = width / 2;
    const baseY = height / 2;
    const { level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const progress = Math.min(crossingLevel, 1);

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const explosionRadius = lerp(0, Math.min(width, height) * 0.8, progress);
    const resScale = Math.min(width, height) / 1080;
    const paletteHues = palette.map(hexToHue);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const angle = (i / MAX_PARTICLES) * Math.PI * 2 + time * 5;
      const seed = i * 123.456 + time;
      const speed = lerp(0.1, 1.2, randSeed(seed));
      const dist = explosionRadius * speed * randSeed(seed + 1);
      const x = baseX + dist * Math.cos(angle);
      const y = baseY + dist * Math.sin(angle);
      const size = lerp(2, 8, randSeed(seed + 2)) * (1 - progress) * resScale;
      const hueBase = (time * 100 + i * 2) % 360;
      const hue = paletteHueAt(paletteHues, hueBase / 360);
      const color = hsvToRgb(hue, 0.85, 1);

      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 * progress * resScale;
      ctx.ellipse(x, y, size, size * 0.6, angle, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = (1 + 2 * progress) * resScale;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8 * progress * resScale;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * size * 4, y + Math.sin(angle) * size * 4);
      ctx.stroke();
    }

    if (progress > 0) {
      ctx.save();
      ctx.globalAlpha = progress * 0.6;
      const glowGradient = ctx.createRadialGradient(baseX, baseY, 10, baseX, baseY, explosionRadius);
      glowGradient.addColorStop(0, palette[0] || '#ffdd33');
      glowGradient.addColorStop(1, 'transparent');
      ctx.fillStyle = glowGradient;
      ctx.beginPath();
      ctx.arc(baseX, baseY, explosionRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export const beatExplosionEffectDefinition = {
  ctor: BeatExplosionEffect,
  icon: '⁕',
  label: { en: 'Beat Explosion', ru: 'Взрыв на бите' },
  category: 'beat',
  audioBias: { bassBoost: 1.2, trebleBoost: 1.0, speed: 1.0 },
  // 8 hues evenly spaced (45° apart) around the wheel at full saturation — reproduces the old
  // hardcoded HSV rainbow sweep as closely as a fixed palette can (same convention as
  // HypnoBurstEffect/LaserSunburstEffect, which had the identical hardcoded-rainbow situation).
  defaultPalette: ['#ff0000', '#ffbf00', '#80ff00', '#00ff40', '#00ffff', '#0040ff', '#8000ff', '#ff00bf'],
} satisfies EffectDefinition;
