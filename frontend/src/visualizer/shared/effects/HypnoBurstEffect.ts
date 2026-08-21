import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const RINGS_COUNT = 30;
const LINES_PER_RING = 120;
const SWIRL_COUNT = 15;
const SWIRL_PETALS = 8;
const BLOB_COUNT = 6;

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

export class HypnoBurstEffect extends BaseEffect {
  readonly name = 'Hypno Burst';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const showCenterDetails = typeof params.showCenterDetails === 'boolean' ? params.showCenterDetails : true;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = Math.min(centerX, centerY);
    const resScale = Math.min(width, height) / 1080;
    const baseHue = (time * 40) % 360;
    const paletteHues = palette.map(hexToHue);

    // Hoisted out of the ring loop — these don't depend on `r`, the original recomputed them
    // (identically) 30 times per frame.
    const bassFactor = data.bass || 0;
    const midFactor = data.mid || 0;
    const trebleFactor = data.treble || 0;

    ctx.lineWidth = 1.5 * resScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let r = 0; r < RINGS_COUNT; r++) {
      const ringRadius = (maxRadius * (r + 1)) / RINGS_COUNT;
      const angleOffset = time * 0.4 * (r % 2 === 0 ? 1 : -1);

      for (let i = 0; i < LINES_PER_RING; i++) {
        const angle = (i / LINES_PER_RING) * 2 * Math.PI + angleOffset;

        const pulsing = 1 + 0.3 * Math.sin(time * 6 + r * 0.8 + i * 0.3);
        const audioMod = 1 + 0.5 * bassFactor * Math.sin(i * 0.5 + time * 10);
        const radius = ringRadius * pulsing * audioMod;

        const xStart = centerX + Math.cos(angle) * radius * 0.9;
        const yStart = centerY + Math.sin(angle) * radius * 0.9;
        const xEnd = centerX + Math.cos(angle) * radius * 1.1;
        const yEnd = centerY + Math.sin(angle) * radius * 1.1;

        const hue = paletteHueAt(paletteHues, (baseHue + (r * 360) / RINGS_COUNT + i * 3) / 360);
        const lightness = 50 + 20 * trebleFactor;
        ctx.strokeStyle = `hsl(${hue}, 100%, ${lightness}%)`;

        ctx.beginPath();
        ctx.moveTo(xStart, yStart);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();
      }
    }

    if (showCenterDetails) {
      for (let s = 0; s < SWIRL_COUNT; s++) {
        const swirlRadius = maxRadius * 0.3 * (1 - s / SWIRL_COUNT);
        const swirlAngle = time * 0.8 + s * ((2 * Math.PI) / SWIRL_COUNT);
        const swirlX = centerX + Math.cos(swirlAngle) * swirlRadius;
        const swirlY = centerY + Math.sin(swirlAngle) * swirlRadius;

        for (let p = 0; p < SWIRL_PETALS; p++) {
          const angle = (p / SWIRL_PETALS) * 2 * Math.PI + swirlAngle * 3;
          const pulse = (4 + 2 * Math.sin(time * 12 + p * 1.5 + s)) * resScale;

          const x = swirlX + Math.cos(angle) * pulse * (1 + midFactor * 0.8);
          const y = swirlY + Math.sin(angle) * pulse * (1 + midFactor * 0.8);

          const hue = paletteHueAt(paletteHues, (baseHue + s * 30 + p * 45) / 360);
          ctx.fillStyle = `hsl(${hue}, 80%, ${60 + 30 * (data.presence || 0)}%)`;

          ctx.beginPath();
          ctx.ellipse(x, y, 2 * resScale, 6 * resScale, angle + time, 0, 2 * Math.PI);
          ctx.fill();
        }
      }

      ctx.lineWidth = 3 * resScale;
      for (let i = 0; i < BLOB_COUNT; i++) {
        const angle = (i / BLOB_COUNT) * 2 * Math.PI + time * 0.3;
        const radius = maxRadius * 0.4 * (1 + 0.3 * (data.energySmoothed || 0));
        const x = centerX + Math.cos(angle) * radius;
        const y = centerY + Math.sin(angle) * radius;

        const pathRadius = (20 + 10 * trebleFactor) * resScale;
        const hue = paletteHueAt(paletteHues, (baseHue + i * 60) / 360);

        const gradient = ctx.createRadialGradient(x, y, 0, x, y, pathRadius);
        gradient.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.9)`);
        gradient.addColorStop(1, `hsla(${hue}, 100%, 40%, 0)`);
        ctx.fillStyle = gradient;

        ctx.beginPath();
        ctx.moveTo(x + pathRadius * Math.cos(time * 5), y + pathRadius * Math.sin(time * 5));
        for (let j = 1; j <= 5; j++) {
          const a = (j / 5) * 2 * Math.PI + time * 5;
          const rr = pathRadius * (1 + 0.3 * Math.sin(j * 7 + time * 10));
          ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

export const hypnoBurstEffectDefinition = {
  ctor: HypnoBurstEffect,
  icon: '◎',
  label: { en: 'Hypno Burst', ru: 'Гипно-вспышка' },
  category: 'geometry',
  fullscreen: true,
  audioBias: { bassBoost: 1.3, trebleBoost: 1.2, speed: 1.0 },
  // 8 hues evenly spaced (45° apart) around the wheel at full saturation — reproduces the old
  // hardcoded `hsl(hue, 100%, ...)` rainbow sweep as closely as a fixed palette can, since the
  // anchors are uniform instead of an arbitrary named palette's uneven hue spacing.
  defaultPalette: ['#ff0000', '#ffbf00', '#80ff00', '#00ff40', '#00ffff', '#0040ff', '#8000ff', '#ff00bf'],
  params: {
    showCenterDetails: {
      type: 'boolean',
      label: { en: 'Center Details', ru: 'Детали в центре' },
      default: true,
    },
  },
} satisfies EffectDefinition;
