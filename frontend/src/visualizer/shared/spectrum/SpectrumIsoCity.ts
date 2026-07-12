import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const DEFAULT_COLUMNS = 7;
const DEFAULT_ROWS = 5;
const DEFAULT_BASE_HEIGHT = 0.15;
const FOOTPRINT_HEIGHT_BUDGET = 0.55;

/** Deterministic per-cell pseudo-random in [0, 1) — no persisted state needed across frames. */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

type IsoCell = { col: number; row: number; cx: number; cy: number; h: number };

export class SpectrumIsoCity extends BaseSpectrumRenderer {
  readonly name = 'Isometric City';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const columns = Math.max(3, Math.min(14, Math.round(
      typeof params.columns === 'number' ? params.columns : DEFAULT_COLUMNS,
    )));
    const rows = Math.max(2, Math.min(10, Math.round(
      typeof params.rows === 'number' ? params.rows : DEFAULT_ROWS,
    )));
    const baseHeightFrac = Math.max(0, Math.min(0.5, typeof params.baseHeight === 'number' ? params.baseHeight : DEFAULT_BASE_HEIGHT));
    const amplitudeScale = typeof params.__amplitudeScale === 'number' ? Math.max(0.1, Math.min(3, params.__amplitudeScale)) : 1;
    const sourceData = data.octaveBands;

    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const brightness = crossingActive ? 1.2 : 1.0;

    const availableWidth = width * 0.88;
    const availableHeight = height * 0.88;
    const sumCR = columns + rows;
    const tileWByWidth = availableWidth / sumCR;
    const tileWByHeight = (availableHeight * FOOTPRINT_HEIGHT_BUDGET * 2) / sumCR;
    const tileW = Math.max(2, Math.min(tileWByWidth, tileWByHeight));
    const tileH = tileW * 0.5;
    const gridFootprintHeight = sumCR * tileH;
    const maxBoxHeightPx = Math.max(10, availableHeight - gridFootprintHeight);

    // One base color per grid column, sampled across the full palette (not just palette[0]),
    // so the skyline reads as a gradient left-to-right instead of a single flat color.
    const columnTones: Array<{ top: string; left: string; right: string; outline: string }> = [];
    for (let col = 0; col < columns; col++) {
      const baseRgb = this.hexToRgb(this.interpolateColor(palette, columns > 1 ? col / (columns - 1) : 0));
      const right = this.shade(baseRgb, 0.35, 'dark');
      columnTones.push({
        top: this.shade(baseRgb, 0.35 + (brightness - 1), 'light'),
        left: `rgb(${baseRgb.r},${baseRgb.g},${baseRgb.b})`,
        right,
        outline: right,
      });
    }

    const cellCount = columns * rows;

    // Shuffle which spectrum sample feeds which logical slot — a plain left-to-right sweep
    // through octaveBands looks like a boring equalizer; a fixed (frame-stable) permutation
    // spreads low/high bands across the grid for visual variety instead.
    const sampleOrder = Array.from({ length: cellCount }, (_, i) => i)
      .sort((a, b) => pseudoRandom(a * 17.31 + 5) - pseudoRandom(b * 17.31 + 5));

    const slotHeights: number[] = new Array(cellCount);
    for (let i = 0; i < cellCount; i++) {
      const sampleIdx = sampleOrder[i];
      const t = (sampleIdx + 0.5) / cellCount;
      const freqPos = t * sourceData.length;
      const freqIndex = Math.floor(freqPos);
      const freqFrac = freqPos - freqIndex;
      const idx0 = Math.min(freqIndex, sourceData.length - 1);
      const idx1 = Math.min(freqIndex + 1, sourceData.length - 1);
      const rawValue = sourceData[idx0] * (1 - freqFrac) + sourceData[idx1] * freqFrac;
      const value = Math.min(1, Math.max(0, rawValue) * brightness);

      const rBase = pseudoRandom(i * 13.1 + 1);
      const rPeak = pseudoRandom(i * 3.3 + 2);
      const baseFrac = baseHeightFrac * (0.7 + rBase * 0.6);
      const audioFrac = value * (0.6 + rPeak * 0.7);
      slotHeights[i] = Math.max(0, baseFrac + audioFrac);
    }

    // Fully random placement — no depth/height correlation at all, just scatter each
    // computed height onto a random grid cell (fixed permutation, stable frame to frame).
    const positions: Array<{ col: number; row: number }> = [];
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) positions.push({ col, row });
    const shuffledPositions = positions
      .map((pos, i) => ({ pos, key: pseudoRandom(i * 29.71 + 13) }))
      .sort((a, b) => a.key - b.key)
      .map((e) => e.pos);

    const heightGrid: number[][] = Array.from({ length: rows }, () => new Array(columns).fill(0));
    for (let i = 0; i < cellCount; i++) {
      const pos = shuffledPositions[i];
      heightGrid[pos.row][pos.col] = slotHeights[i];
    }

    const cells: IsoCell[] = [];
    // Bounding box of the *ground plane only* (no building height) — used to anchor the
    // grid so the floor stays put frame to frame instead of drifting with audio-driven height.
    let minX = Infinity, maxX = -Infinity, minGroundY = Infinity;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const hFrac = heightGrid[row][col];
        const h = hFrac * maxBoxHeightPx * amplitudeScale;

        const cx = (col - row) * tileW;
        const cy = (col + row) * tileH;
        cells.push({ col, row, cx, cy, h });

        minX = Math.min(minX, cx - tileW);
        maxX = Math.max(maxX, cx + tileW);
        minGroundY = Math.min(minGroundY, cy - tileH);
      }
    }

    const offsetX = width / 2 - (minX + maxX) / 2;
    const contentTop = (height - availableHeight) / 2;
    const offsetY = contentTop + maxBoxHeightPx - minGroundY;

    cells.sort((a, b) => (a.col + a.row) - (b.col + b.row) || a.row - b.row);

    for (const cell of cells) {
      if (cell.h <= 0.5) continue;
      const x = cell.cx + offsetX;
      const y = cell.cy + offsetY;
      const h = cell.h;
      const tones = columnTones[cell.col];

      this.fillPoly(ctx, [
        [x, y - h - tileH],
        [x + tileW, y - h],
        [x, y - h + tileH],
        [x - tileW, y - h],
      ], tones.top, tones.outline);

      this.fillPoly(ctx, [
        [x - tileW, y - h],
        [x, y - h + tileH],
        [x, y + tileH],
        [x - tileW, y],
      ], tones.left, tones.outline);

      this.fillPoly(ctx, [
        [x, y - h + tileH],
        [x + tileW, y - h],
        [x + tileW, y],
        [x, y + tileH],
      ], tones.right, tones.outline);
    }
  }

  private fillPoly(ctx: Ctx2D, pts: Array<[number, number]>, fill: string, stroke: string): void {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const scaled = Math.max(0, Math.min(1, t)) * (palette.length - 1);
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
    const clampedAmt = Math.max(0, Math.min(1, amt));
    const r = Math.round(color.r + (target - color.r) * clampedAmt);
    const g = Math.round(color.g + (target - color.g) * clampedAmt);
    const b = Math.round(color.b + (target - color.b) * clampedAmt);
    return `rgb(${r},${g},${b})`;
  }
}

export const spectrumIsoCityDefinition = {
  ctor: SpectrumIsoCity,
  icon: '◧',
  label: { en: 'Isometric Columns', ru: 'Изометрические столбцы' },
  audioBias: { bassBoost: 1.1, trebleBoost: 0.65, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.1,
  },
  params: {
    columns: {
      type: 'number',
      label: { en: 'Columns', ru: 'Столбцы' },
      default: DEFAULT_COLUMNS,
      min: 3,
      max: 14,
      step: 1,
    },
    rows: {
      type: 'number',
      label: { en: 'Rows', ru: 'Ряды' },
      default: DEFAULT_ROWS,
      min: 2,
      max: 10,
      step: 1,
    },
    baseHeight: {
      type: 'number',
      label: { en: 'Base height', ru: 'Высота базы' },
      default: DEFAULT_BASE_HEIGHT,
      min: 0,
      max: 0.5,
      step: 0.01,
    },
  },
} satisfies SpectrumDefinition;
