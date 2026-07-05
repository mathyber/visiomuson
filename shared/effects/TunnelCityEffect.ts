import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

// Same isometric grid as the "Isometric City" spectrum renderer (x = (col-row)*tileW,
// y = (col+row)*tileH), but now animated as a conveyor on both axes at once: `col` and `row`
// are continuous values that grow toward the camera over time (col+row increasing = closer),
// then wrap back to the far plane — exactly the GridTunnelEffect trick (`wrap01`, a fixed slot
// count cycling far-to-near), just driving the two iso axes instead of a single z-depth. Because
// the axes wrap independently, new buildings appear to spawn from *both* back edges of the
// diamond (the col=0 edge and the row=0 edge) rather than from one vanishing point.

const FOOTPRINT_HEIGHT_BUDGET = 0.55;
const BASE_RATE = 0.25; // laps/sec at baseSpeed=1, no audio boost
// Blows the ground grid up past what "fits the frame" so its nearest point (the front corner
// of the diamond, closest to camera) falls below the visible canvas instead of poking into
// view as a pointy tip — building height headroom is computed from the un-boosted size first,
// so only the ground footprint grows, not the max building height.
const FRONT_CROP_SCALE = 2.2;

const DEFAULT_COLUMNS = 7;
const DEFAULT_ROWS = 5;
const DEFAULT_GAP = 0.06;
const DEFAULT_BASE_HEIGHT = 0.15;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function wrap01(v: number): number {
  const r = v % 1;
  return r < 0 ? r + 1 : r;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/** Deterministic pseudo-random in [0, 1) — seeded from indices, no extra state needed. */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export class TunnelCityEffect extends BaseEffect {
  readonly name = 'Tunnel City';

  private distanceAccum = 0; // unwrapped, monotonically increasing
  private prevActive = false;
  private warpAmt = 0; // decaying hyperspace-jump boost, 0..1
  private heights: number[][] = []; // [col][row] persisted height fraction, re-rolled on respawn
  private lastLapCol: number[] = []; // [col] last lap index seen — detects back-left respawns
  private lastLapRow: number[] = []; // [row] last lap index seen — detects back-right respawns

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      columns: clamp(Math.round(numParam(params, 'columns', DEFAULT_COLUMNS)), 3, 14),
      rows: clamp(Math.round(numParam(params, 'rows', DEFAULT_ROWS)), 3, 16),
      gap: clamp(numParam(params, 'gap', DEFAULT_GAP), 0, 0.7),
      baseHeight: clamp(numParam(params, 'baseHeight', DEFAULT_BASE_HEIGHT), 0, 0.5),
      showFloor: typeof params.showFloor === 'boolean' ? params.showFloor : true,
      showEdges: typeof params.showEdges === 'boolean' ? params.showEdges : false,
      baseSpeed: clamp(numParam(params, 'baseSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.6), 0, 2),
      warpOnHits: typeof params.warpOnHits === 'boolean' ? params.warpOnHits : true,
      warpStrength: clamp(numParam(params, 'warpStrength', 2.2), 1, 6),
    };
  }

  private ensureCapacity(columns: number, rows: number): void {
    if (this.heights.length !== columns || this.heights[0]?.length !== rows) {
      this.heights = Array.from({ length: columns }, () => new Array(rows).fill(0));
    }
    if (this.lastLapCol.length !== columns) {
      this.lastLapCol = new Array(columns).fill(Number.POSITIVE_INFINITY);
    }
    if (this.lastLapRow.length !== rows) {
      this.lastLapRow = new Array(rows).fill(Number.POSITIVE_INFINITY);
    }
  }

  private sampleSpectrum(sourceData: Float32Array, t: number): number {
    const freqPos = clamp01(t) * sourceData.length;
    const freqIndex = Math.floor(freqPos);
    const freqFrac = freqPos - freqIndex;
    const idx0 = Math.min(freqIndex, sourceData.length - 1);
    const idx1 = Math.min(freqIndex + 1, sourceData.length - 1);
    return clamp01(sourceData[idx0] * (1 - freqFrac) + sourceData[idx1] * freqFrac);
  }

  private step(dt: number, data: AudioData, p: ReturnType<TunnelCityEffect['resolveParams']>): void {
    this.ensureCapacity(p.columns, p.rows);

    const { active } = resolveCrossings(data, p.sources);
    if (p.warpOnHits && active && !this.prevActive) this.warpAmt = 1;
    this.prevActive = active;
    this.warpAmt *= Math.exp(-2.2 * dt);

    const audioMul = clamp(1 + ((data.energySmoothed ?? 0) - 0.3) * p.audioSpeedBoost, 0.3, 3);
    const warpMul = 1 + this.warpAmt * (p.warpStrength - 1);
    const rate = p.baseSpeed * BASE_RATE * audioMul * warpMul;

    this.distanceAccum += rate * dt;

    const changedCol = new Array<boolean>(p.columns).fill(false);
    for (let a = 0; a < p.columns; a++) {
      const lap = Math.floor(this.distanceAccum - a / p.columns);
      if (lap !== this.lastLapCol[a]) {
        this.lastLapCol[a] = lap;
        changedCol[a] = true;
      }
    }
    const changedRow = new Array<boolean>(p.rows).fill(false);
    for (let b = 0; b < p.rows; b++) {
      const lap = Math.floor(this.distanceAccum - b / p.rows);
      if (lap !== this.lastLapRow[b]) {
        this.lastLapRow[b] = lap;
        changedRow[b] = true;
      }
    }

    // Re-roll height for any cell whose column just respawned at the back-left edge, or whose
    // row just respawned at the back-right edge — one of the grid's two "back sides".
    const sourceData = data.octaveBands;
    for (let a = 0; a < p.columns; a++) {
      if (!changedCol[a]) continue;
      for (let b = 0; b < p.rows; b++) this.rollHeight(sourceData, p, a, b);
    }
    for (let b = 0; b < p.rows; b++) {
      if (!changedRow[b]) continue;
      for (let a = 0; a < p.columns; a++) this.rollHeight(sourceData, p, a, b);
    }
  }

  private rollHeight(sourceData: Float32Array, p: ReturnType<TunnelCityEffect['resolveParams']>, a: number, b: number): void {
    const lapKey = this.lastLapCol[a] * 31.7 + this.lastLapRow[b] * 17.3;
    const sampleT = pseudoRandom(a * 12.9 + b * 5.7 + lapKey + 3);
    const value = this.sampleSpectrum(sourceData, sampleT);

    const rBase = pseudoRandom(a * 5.3 + b * 9.1 + lapKey + 11);
    const rPeak = pseudoRandom(a * 9.1 + b * 3.3 + lapKey + 17);
    const baseFrac = p.baseHeight * (0.7 + rBase * 0.6);
    const audioFrac = value * (0.6 + rPeak * 0.7);
    this.heights[a][b] = Math.max(0, baseFrac + audioFrac);
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      distanceAccum: this.distanceAccum,
      prevActive: this.prevActive,
      warpAmt: this.warpAmt,
      heights: this.heights,
      lastLapCol: this.lastLapCol,
      lastLapRow: this.lastLapRow,
    };
  }

  override setState(state: EffectState): void {
    if (typeof state.distanceAccum === 'number') this.distanceAccum = state.distanceAccum;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.warpAmt === 'number') this.warpAmt = clamp01(state.warpAmt);
    if (Array.isArray(state.heights)) this.heights = state.heights as number[][];
    if (Array.isArray(state.lastLapCol)) this.lastLapCol = state.lastLapCol as number[];
    if (Array.isArray(state.lastLapRow)) this.lastLapRow = state.lastLapRow as number[];
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, p);

    const { active: crossingActive } = resolveCrossings(data, p.sources);
    const brightness = crossingActive ? 1.2 : 1.0;

    const availableWidth = width * 0.88;
    const availableHeight = height * 0.88;
    const sumCR = p.columns + p.rows;
    const tileWByWidth = availableWidth / sumCR;
    const tileWByHeight = (availableHeight * FOOTPRINT_HEIGHT_BUDGET * 2) / sumCR;
    const baseTileW = Math.max(2, Math.min(tileWByWidth, tileWByHeight));
    const baseTileH = baseTileW * 0.5;
    const gridFootprintHeight = sumCR * baseTileH;
    const maxBoxHeightPx = Math.max(10, availableHeight - gridFootprintHeight);

    const tileW = baseTileW * FRONT_CROP_SCALE;
    const tileH = tileW * 0.5;
    const footprintScale = 1 - p.gap;
    const boxTileW = tileW * footprintScale;
    const boxTileH = tileH * footprintScale;

    // Ground-plane-only bounding box (ignores building height and the conveyor animation —
    // effective col/row always stay within [0, columns) / [0, rows)) anchors the grid so the
    // floor doesn't drift as heights or animation phase change.
    let minX = Infinity, maxX = -Infinity, minGroundY = Infinity;
    for (let row = 0; row < p.rows; row++) {
      for (let col = 0; col < p.columns; col++) {
        const cx0 = (col - row) * tileW;
        const cy0 = (col + row) * tileH;
        minX = Math.min(minX, cx0 - tileW);
        maxX = Math.max(maxX, cx0 + tileW);
        minGroundY = Math.min(minGroundY, cy0 - tileH);
      }
    }
    const offsetX = width / 2 - (minX + maxX) / 2;
    const contentTop = (height - availableHeight) / 2;
    const offsetY = contentTop + maxBoxHeightPx - minGroundY;

    // Floor plane shaped like the actual ground diamond (not a full-width rectangle) — the
    // union of every tile's own diamond footprint is itself a bigger diamond/parallelogram
    // whose 4 corners are the outermost vertices of the four corner tiles. Drawn before the
    // buildings so their faces paint over it and only the gaps between them show floor.
    if (p.showFloor) {
      const floorTop: [number, number] = [0 + offsetX, -tileH + offsetY];
      const floorRight: [number, number] = [p.columns * tileW + offsetX, (p.columns - 1) * tileH + offsetY];
      const floorBottom: [number, number] = [(p.columns - p.rows) * tileW + offsetX, (p.columns + p.rows - 1) * tileH + offsetY];
      const floorLeft: [number, number] = [-p.rows * tileW + offsetX, (p.rows - 1) * tileH + offsetY];
      const floorColor = palette[0] ?? '#ffffff';
      this.fillPoly(ctx, [floorTop, floorRight, floorBottom, floorLeft], floorColor);
    }

    // One base color per grid column, sampled across the full palette.
    const columnTones: Array<{ top: string; left: string; right: string; outline: string }> = [];
    for (let col = 0; col < p.columns; col++) {
      const baseRgb = this.hexToRgb(this.interpolateColor(palette, p.columns > 1 ? col / (p.columns - 1) : 0));
      const right = this.shade(baseRgb, 0.35, 'dark');
      columnTones.push({
        top: this.shade(baseRgb, 0.35 + (brightness - 1), 'light'),
        left: `rgb(${baseRgb.r},${baseRgb.g},${baseRgb.b})`,
        right,
        outline: right,
      });
    }

    type Cell = { col: number; effCol: number; effRow: number; h: number };
    const cells: Cell[] = [];
    for (let a = 0; a < p.columns; a++) {
      const effCol = p.columns * wrap01(this.distanceAccum - a / p.columns);
      for (let b = 0; b < p.rows; b++) {
        const effRow = p.rows * wrap01(this.distanceAccum - b / p.rows);
        const h = (this.heights[a]?.[b] ?? 0) * maxBoxHeightPx;
        if (h <= 0.5) continue;
        cells.push({ col: a, effCol, effRow, h });
      }
    }
    cells.sort((c1, c2) => (c1.effCol + c1.effRow) - (c2.effCol + c2.effRow));

    for (const cell of cells) {
      const x = (cell.effCol - cell.effRow) * tileW + offsetX;
      const y = (cell.effCol + cell.effRow) * tileH + offsetY;
      const h = cell.h;
      const tones = columnTones[cell.col];

      const edgeStroke = p.showEdges ? tones.outline : undefined;

      this.fillPoly(ctx, [
        [x, y - h - boxTileH],
        [x + boxTileW, y - h],
        [x, y - h + boxTileH],
        [x - boxTileW, y - h],
      ], tones.top, edgeStroke);

      this.fillPoly(ctx, [
        [x - boxTileW, y - h],
        [x, y - h + boxTileH],
        [x, y + boxTileH],
        [x - boxTileW, y],
      ], tones.left, edgeStroke);

      this.fillPoly(ctx, [
        [x, y - h + boxTileH],
        [x + boxTileW, y - h],
        [x + boxTileW, y],
        [x, y + boxTileH],
      ], tones.right, edgeStroke);
    }
  }

  private fillPoly(ctx: Ctx2D, pts: Array<[number, number]>, fill: string, stroke?: string): void {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const scaled = clamp01(t) * (palette.length - 1);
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
    const clampedAmt = clamp01(amt);
    const r = Math.round(color.r + (target - color.r) * clampedAmt);
    const g = Math.round(color.g + (target - color.g) * clampedAmt);
    const b = Math.round(color.b + (target - color.b) * clampedAmt);
    return `rgb(${r},${g},${b})`;
  }
}

export const tunnelCityEffectDefinition = {
  ctor: TunnelCityEffect,
  icon: '◫',
  label: { en: 'Block Conveyor', ru: 'Блочный конвейер' },
  category: 'perspective',
  fullscreen: true,
  stateful: true,
  usesSpectrum: true,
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
      min: 3,
      max: 16,
      step: 1,
    },
    gap: {
      type: 'number',
      label: { en: 'Gap', ru: 'Промежуток' },
      default: DEFAULT_GAP,
      min: 0,
      max: 0.7,
      step: 0.05,
    },
    baseHeight: {
      type: 'number',
      label: { en: 'Base height', ru: 'Высота базы' },
      default: DEFAULT_BASE_HEIGHT,
      min: 0,
      max: 0.5,
      step: 0.01,
    },
    showFloor: {
      type: 'boolean',
      label: { en: 'Show floor', ru: 'Показывать пол' },
      default: true,
    },
    showEdges: {
      type: 'boolean',
      label: { en: 'Show edges', ru: 'Показывать грани' },
      default: false,
    },
    baseSpeed: {
      type: 'number',
      label: { en: 'Cruise speed', ru: 'Крейсерская скорость' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    audioSpeedBoost: {
      type: 'number',
      label: { en: 'Speed (audio)', ru: 'Скорость (аудио)' },
      default: 0.6,
      min: 0,
      max: 2,
      step: 0.05,
    },
    warpOnHits: {
      type: 'boolean',
      label: { en: 'Warp jump on hits', ru: 'Прыжок на ударах' },
      default: true,
    },
    warpStrength: {
      type: 'number',
      label: { en: 'Warp strength', ru: 'Сила прыжка' },
      default: 2.2,
      min: 1,
      max: 6,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
