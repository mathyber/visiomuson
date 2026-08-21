import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const DEFAULT_COLUMN_COUNT = 36;
const DEFAULT_SPREAD = 0.55;
const DEFAULT_DEPTH = 10;
const DEFAULT_BASE_HEIGHT = 0.06;
const FIXED_WIDTH_FRAC = 0.78;
const MIN_WIDTH_FRAC = 0.18;
const MAX_WIDTH_FRAC = 0.98;

/** Deterministic per-index pseudo-random in [0, 1) — no persisted state needed across frames. */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export class Spectrum3DBars extends BaseSpectrumRenderer {
  readonly name = '3D Bars';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const columnCount = Math.max(12, Math.min(90, Math.round(
      typeof params.columnCount === 'number' ? params.columnCount : DEFAULT_COLUMN_COUNT,
    )));
    const spread = Math.max(0, Math.min(1, typeof params.spread === 'number' ? params.spread : DEFAULT_SPREAD));
    const depth = Math.max(0, Math.min(30, typeof params.depth === 'number' ? params.depth : DEFAULT_DEPTH));
    const baseHeightFrac = Math.max(0, Math.min(0.3, typeof params.baseHeight === 'number' ? params.baseHeight : DEFAULT_BASE_HEIGHT));
    const amplitudeScale = typeof params.__amplitudeScale === 'number' ? Math.max(0.1, Math.min(3, params.__amplitudeScale)) : 1;
    const sourceData = data.octaveBands;

    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const brightness = crossingActive ? 1.25 : 1.0;
    const lightenAmt = 0.22 * brightness;

    const slotWidth = width / columnCount;
    // depth is authored as "px @1080p" while colWidth/slotWidth scale with the canvas — without
    // this, the isometric bevel stays a fixed pixel size while the columns it's drawn on shrink
    // at low resolution, so the bevel reads as proportionally much deeper at 360p than at 1080p.
    const depthScaled = depth * (Math.min(width, height) / 1080);

    for (let i = 0; i < columnCount; i++) {
      const rWidth = pseudoRandom(i * 12.9898 + 1);
      const rOffset = pseudoRandom(i * 78.233 + 2);
      const rBase = pseudoRandom(i * 37.719 + 3);
      const rPeak = pseudoRandom(i * 94.673 + 4);

      const widthFrac = Math.max(
        MIN_WIDTH_FRAC,
        Math.min(MAX_WIDTH_FRAC, FIXED_WIDTH_FRAC + (rWidth - 0.5) * spread),
      );
      const colWidth = widthFrac * slotWidth;
      const slack = slotWidth - colWidth;
      const xOffset = (rOffset - 0.5) * spread * slack;
      const x = i * slotWidth + slack / 2 + xOffset;

      const freqPos = (i / columnCount) * sourceData.length;
      const freqIndex = Math.floor(freqPos);
      const freqFrac = freqPos - freqIndex;
      const idx0 = Math.min(freqIndex, sourceData.length - 1);
      const idx1 = Math.min(freqIndex + 1, sourceData.length - 1);
      const rawValue = sourceData[idx0] * (1 - freqFrac) + sourceData[idx1] * freqFrac;
      const value = Math.min(1, Math.max(0, rawValue) * brightness);

      const baseFrac = baseHeightFrac * (0.6 + rBase * 0.8);
      const audioFrac = value * (0.55 + rPeak * 0.35);
      const colHeight = Math.max(0, Math.min(1, baseFrac + audioFrac)) * height * amplitudeScale;

      if (colHeight <= 0.5 || colWidth <= 0.5) continue;

      const y = height - colHeight;
      const frontRgb = this.hexToRgb(this.interpolateColor(palette, columnCount > 1 ? i / (columnCount - 1) : 0));
      const frontColor = `rgb(${frontRgb.r},${frontRgb.g},${frontRgb.b})`;

      ctx.fillStyle = frontColor;
      ctx.fillRect(x, y, colWidth, colHeight);

      if (depth > 0.5) {
        const topColor = this.shade(frontRgb, 0.32 + lightenAmt, 'light');
        ctx.fillStyle = topColor;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + depthScaled, y - depthScaled);
        ctx.lineTo(x + colWidth + depthScaled, y - depthScaled);
        ctx.lineTo(x + colWidth, y);
        ctx.closePath();
        ctx.fill();

        const sideColor = this.shade(frontRgb, 0.38, 'dark');
        ctx.fillStyle = sideColor;
        ctx.beginPath();
        ctx.moveTo(x + colWidth, y);
        ctx.lineTo(x + colWidth + depthScaled, y - depthScaled);
        ctx.lineTo(x + colWidth + depthScaled, y - depthScaled + colHeight);
        ctx.lineTo(x + colWidth, y + colHeight);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const scaled = t * (palette.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;

    const c1 = this.hexToRgb(palette[Math.min(idx, palette.length - 1)]);
    const c2 = this.hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);

    const r = Math.round(c1.r + (c2.r - c1.r) * frac);
    const g = Math.round(c1.g + (c2.g - c1.g) * frac);
    const b = Math.round(c1.b + (c2.b - c1.b) * frac);

    return `rgb(${r},${g},${b})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    if (hex.startsWith('rgb')) {
      const m = hex.match(/[\d.]+/g);
      if (m && m.length >= 3) return { r: Number(m[0]), g: Number(m[1]), b: Number(m[2]) };
      return { r: 255, g: 255, b: 255 };
    }
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16),
    };
  }

  private shade(color: { r: number; g: number; b: number }, amt: number, toward: 'light' | 'dark'): string {
    const target = toward === 'light' ? 255 : 0;
    const r = Math.round(color.r + (target - color.r) * amt);
    const g = Math.round(color.g + (target - color.g) * amt);
    const b = Math.round(color.b + (target - color.b) * amt);
    return `rgb(${r},${g},${b})`;
  }
}

export const spectrum3DBarsDefinition = {
  ctor: Spectrum3DBars,
  icon: '▮',
  label: { en: '3D Bars', ru: '3D-столбы' },
  audioBias: { bassBoost: 1.1, trebleBoost: 0.65, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.1,
  },
  params: {
    columnCount: {
      type: 'number',
      label: { en: 'Columns', ru: 'Столбы' },
      default: DEFAULT_COLUMN_COUNT,
      min: 12,
      max: 90,
      step: 1,
    },
    spread: {
      type: 'number',
      label: { en: 'Spread', ru: 'Разброс' },
      default: DEFAULT_SPREAD,
      min: 0,
      max: 1,
      step: 0.05,
    },
    depth: {
      type: 'number',
      label: { en: 'Depth (px @1080h)', ru: 'Глубина (px @1080h)' },
      default: DEFAULT_DEPTH,
      min: 0,
      max: 30,
      step: 1,
    },
    baseHeight: {
      type: 'number',
      label: { en: 'Base height', ru: 'Высота базы' },
      default: DEFAULT_BASE_HEIGHT,
      min: 0,
      max: 0.3,
      step: 0.01,
    },
  },
} satisfies SpectrumDefinition;
