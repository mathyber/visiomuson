import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// PCB-style orthogonal traces on a fixed logical grid (resolution-independent — grid
// coords are converted to screen space at draw time). Each trace is a random axis-aligned
// walk; a single light pulse loops along its length forever, at a speed proportional to
// 1/totalLength so pulses feel like they travel at one constant real-world speed
// regardless of how long an individual trace is.
type Point = { gx: number; gy: number };

type Trace = {
  points: Point[];
  segLengths: number[]; // Manhattan length of each segment, parallel to points
  totalLength: number;
  colorSeed: number;
  phase: number; // 0..1, current pulse position along the trace
};

const GRID_ROWS = 9; // baseline vertical granularity; columns adapt to aspect so cells stay square
const BASE_RATE = 5; // grid cells/sec traversal speed at pulseSpeed=1, no audio boost
const TRAIL_FRAC = 0.05;
const PAD_SIZE_PX = 3.2;
const DEFAULT_SEED = 7331;

function toUint32(value: number): number {
  return Math.floor(value) >>> 0;
}

/** Column count that keeps grid cells square for the current frame aspect ratio. */
function gridCols(width: number, height: number): number {
  return Math.max(4, Math.round(GRID_ROWS * (width / Math.max(1, height))));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

function oppositeDir(d: number): number {
  return d === 0 ? 1 : d === 1 ? 0 : d === 2 ? 3 : 2;
}

function finalizeTrace(points: Point[], colorSeed: number, phase: number): Trace {
  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const segLen = Math.abs(points[i + 1].gx - points[i].gx) + Math.abs(points[i + 1].gy - points[i].gy);
    segLengths.push(segLen);
    totalLength += segLen;
  }
  return { points, segLengths, totalLength: Math.max(1, totalLength), colorSeed, phase };
}

function spawnTrace(rng: () => number, cols: number): Trace {
  let gx = Math.floor(rng() * cols);
  let gy = 1 + Math.floor(rng() * (GRID_ROWS - 2));
  const points: Point[] = [{ gx, gy }];
  const stepCount = 5 + Math.floor(rng() * 7);
  let lastDir = -1;

  for (let i = 0; i < stepCount; i++) {
    const dirs = [0, 1, 2, 3].filter((d) => d !== oppositeDir(lastDir));
    const dir = dirs[Math.floor(rng() * dirs.length)];
    const stepLen = 1 + Math.floor(rng() * 3);
    if (dir === 0) gx = clamp(gx + stepLen, 0, cols);
    else if (dir === 1) gx = clamp(gx - stepLen, 0, cols);
    else if (dir === 2) gy = clamp(gy + stepLen, 0, GRID_ROWS);
    else gy = clamp(gy - stepLen, 0, GRID_ROWS);

    const last = points[points.length - 1];
    if (gx === last.gx && gy === last.gy) continue; // clamped against the edge — skip degenerate segment
    points.push({ gx, gy });
    lastDir = dir;
  }

  return finalizeTrace(points, Math.floor(rng() * 1000), rng());
}

function pointAtFraction(trace: Trace, t: number): Point {
  if (trace.points.length < 2) return trace.points[0] ?? { gx: 0, gy: 0 };
  let target = clamp01(t) * trace.totalLength;
  for (let i = 0; i < trace.segLengths.length; i++) {
    const segLen = trace.segLengths[i];
    if (target <= segLen || i === trace.segLengths.length - 1) {
      const frac = segLen > 0 ? clamp01(target / segLen) : 0;
      const a = trace.points[i], b = trace.points[i + 1];
      return { gx: a.gx + (b.gx - a.gx) * frac, gy: a.gy + (b.gy - a.gy) * frac };
    }
    target -= segLen;
  }
  return trace.points[trace.points.length - 1];
}

/** Points from t0 to t1 along the trace, including any bend vertices in between —
 * a straight line from pointAtFraction(t0) to pointAtFraction(t1) would cut corners
 * diagonally whenever the range spans a bend. */
function pointsAlongRange(trace: Trace, t0: number, t1: number): Point[] {
  const start = clamp01(t0);
  const end = clamp01(t1);
  const points: Point[] = [pointAtFraction(trace, start)];
  let cum = 0;
  for (let i = 0; i < trace.segLengths.length; i++) {
    cum += trace.segLengths[i];
    const vertexT = cum / trace.totalLength;
    if (vertexT > start && vertexT < end) points.push({ ...trace.points[i + 1] });
  }
  points.push(pointAtFraction(trace, end));
  return points;
}

export class CircuitTracesEffect extends BaseEffect {
  readonly name = 'Grid Pulse';

  private traces: Trace[] = [];
  private prevActive = false;
  private pulse = 0; // decaying crossing-triggered "power surge", 0..1
  /** Column count the current traces were generated for — if this changes (aspect ratio
   * change) the stored grid coordinates would be reinterpreted onto a different-shaped
   * grid, leaving the pattern confined to a corner. Regenerate instead. */
  private lastCols = 0;

  private seed = toUint32(DEFAULT_SEED);
  private rng = this.seed;

  private rand(): number {
    this.rng = (1664525 * this.rng + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }

  private resolveSeed(params: EffectParams = {}): number {
    const raw = params.seed;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return toUint32(DEFAULT_SEED);
    }
    return toUint32(raw);
  }

  private ensureSeed(params?: EffectParams): void {
    const next = this.resolveSeed(params);
    if (next === this.seed) return;
    this.seed = next;
    this.rng = next;
    this.traces = [];
    this.lastCols = 0;
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      traceCount: clamp(Math.round(numParam(params, 'traceCount', 18)), 6, 40),
      pulseSpeed: clamp(numParam(params, 'pulseSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.7), 0, 2),
      pulseOnHits: typeof params.pulseOnHits === 'boolean' ? params.pulseOnHits : true,
      pulseBoost: clamp(numParam(params, 'pulseBoost', 2), 1, 5),
      baseOpacity: clamp(numParam(params, 'baseOpacity', 0.18), 0.05, 0.6),
      glow: clamp(numParam(params, 'glow', 1), 0, 3),
    };
  }

  private ensureTraceCount(target: number, cols: number): void {
    const rng = this.rand.bind(this);
    while (this.traces.length < target) this.traces.push(spawnTrace(rng, cols));
    while (this.traces.length > target) this.traces.pop();
  }

  private step(dt: number, data: AudioData, width: number, height: number, p: ReturnType<CircuitTracesEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.pulseOnHits && active && !this.prevActive) this.pulse = 1;
    this.prevActive = active;
    this.pulse *= Math.exp(-3.5 * dt);

    const cols = gridCols(width, height);
    if (cols !== this.lastCols) {
      this.traces = [];
      this.lastCols = cols;
    }
    this.ensureTraceCount(p.traceCount, cols);

    const energy = clamp01(data.energySmoothed ?? 0);
    const audioMul = 1 + energy * p.audioSpeedBoost;
    const boostMul = 1 + this.pulse * (p.pulseBoost - 1);
    const rate = BASE_RATE * p.pulseSpeed * audioMul * boostMul;

    for (const trace of this.traces) {
      trace.phase = (trace.phase + (dt * rate) / trace.totalLength) % 1;
    }
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params?: EffectParams): void {
    this.ensureSeed(params);
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, width, height, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      traces: this.traces.map((t) => ({ points: t.points.map((pt) => ({ ...pt })), colorSeed: t.colorSeed, phase: t.phase })),
      prevActive: this.prevActive,
      pulse: this.pulse,
      lastCols: this.lastCols,
      seed: this.seed,
      rng: this.rng,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.traces;
    if (Array.isArray(raw)) {
      this.traces = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const rawPoints = o.points;
        const points = Array.isArray(rawPoints)
          ? rawPoints.flatMap((pt) => {
              if (!pt || typeof pt !== 'object') return [];
              const po = pt as Record<string, unknown>;
              return typeof po.gx === 'number' && typeof po.gy === 'number' ? [{ gx: po.gx, gy: po.gy }] : [];
            })
          : [];
        if (points.length < 2) return [];
        const colorSeed = typeof o.colorSeed === 'number' ? o.colorSeed : 0;
        const phase = typeof o.phase === 'number' ? clamp01(o.phase) : 0;
        return [finalizeTrace(points, colorSeed, phase)];
      });
    }
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.pulse === 'number') this.pulse = clamp01(state.pulse);
    if (typeof state.lastCols === 'number') this.lastCols = state.lastCols;
    if (typeof state.seed === 'number' && Number.isFinite(state.seed)) this.seed = toUint32(state.seed);
    if (typeof state.rng === 'number' && Number.isFinite(state.rng)) this.rng = toUint32(state.rng);
  }

  private drawPad(ctx: Ctx2D, pt: Point, width: number, height: number, cols: number, color: string, alpha: number): void {
    const x = (pt.gx / cols) * width;
    const y = (pt.gy / GRID_ROWS) * height;
    const s = PAD_SIZE_PX * (Math.min(width, height) / 1080);
    ctx.fillStyle = toRgba(color, alpha);
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.ensureSeed(params);
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, width, height, p);

    const resScale = Math.min(width, height) / 1080;
    const cols = gridCols(width, height);
    const fallback = '#7fe0ff';
    const toScreen = (pt: Point) => ({ x: (pt.gx / cols) * width, y: (pt.gy / GRID_ROWS) * height });

    ctx.save();

    for (const trace of this.traces) {
      const color = getPaletteColor(palette, trace.colorSeed, fallback);

      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = toRgba(color, p.baseOpacity);
      ctx.lineWidth = Math.max(1, 1.4 * resScale);
      ctx.beginPath();
      for (let i = 0; i < trace.points.length; i++) {
        const s = toScreen(trace.points[i]);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();

      this.drawPad(ctx, trace.points[0], width, height, cols, color, p.baseOpacity * 2.4);
      this.drawPad(ctx, trace.points[trace.points.length - 1], width, height, cols, color, p.baseOpacity * 2.4);

      const trailPts = pointsAlongRange(trace, trace.phase - TRAIL_FRAC, trace.phase).map(toScreen);
      const flashAlpha = clamp(0.55 + this.pulse * 0.4, 0, 0.95);
      const coreWidth = Math.max(1, 2.4 * resScale);

      const strokeTrail = () => {
        ctx.beginPath();
        for (let i = 0; i < trailPts.length; i++) {
          if (i === 0) ctx.moveTo(trailPts[i].x, trailPts[i].y);
          else ctx.lineTo(trailPts[i].x, trailPts[i].y);
        }
        ctx.stroke();
      };

      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      if (p.glow > 0) {
        ctx.strokeStyle = toRgba(color, clamp(0.3 * p.glow, 0, 0.6));
        ctx.lineWidth = coreWidth * (2 + p.glow);
        strokeTrail();
      }
      ctx.strokeStyle = toRgba(color, flashAlpha);
      ctx.lineWidth = coreWidth;
      strokeTrail();
    }

    ctx.restore();
  }
}

export const circuitTracesEffectDefinition = {
  ctor: CircuitTracesEffect,
  icon: '⌁',
  label: { en: 'Grid Pulse', ru: 'Импульс-сетка' },
  category: 'geometry',
  fullscreen: true,
  audioBias: { bassBoost: 0.8, trebleBoost: 1.2, speed: 1.0 },
  stateful: true,
  params: {
    traceCount: {
      type: 'number',
      label: { en: 'Traces', ru: 'Дорожек' },
      default: 18,
      min: 6,
      max: 40,
      step: 1,
    },
    pulseSpeed: {
      type: 'number',
      label: { en: 'Pulse speed', ru: 'Скорость импульса' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    audioSpeedBoost: {
      type: 'number',
      label: { en: 'Speed (audio)', ru: 'Скорость (аудио)' },
      default: 0.7,
      min: 0,
      max: 2,
      step: 0.05,
    },
    pulseOnHits: {
      type: 'boolean',
      label: { en: 'Power surge on hits', ru: 'Скачок на ударах' },
      default: true,
    },
    pulseBoost: {
      type: 'number',
      label: { en: 'Surge strength', ru: 'Сила скачка' },
      default: 2,
      min: 1,
      max: 5,
      step: 0.1,
    },
    baseOpacity: {
      type: 'number',
      label: { en: 'Board visibility', ru: 'Видимость платы' },
      default: 0.18,
      min: 0.05,
      max: 0.6,
      step: 0.02,
    },
    glow: {
      type: 'number',
      label: { en: 'Pulse glow', ru: 'Свечение импульса' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.05,
    },
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: 'Сид' },
      default: DEFAULT_SEED,
      min: 0,
      max: 999_999,
      step: 1,
      ui: 'input',
    },
  },
} satisfies EffectDefinition;
