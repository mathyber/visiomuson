import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';
import { layerKeyToSeed32 } from './layerInstanceSeed.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

function lcg(s: number): number {
  return ((1664525 * (s >>> 0) + 1013904223) >>> 0);
}
function lcgf(s: number): { v: number; s: number } {
  const n = lcg(s);
  return { v: n / 0x100000000, s: n };
}
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

type Pt = { x: number; y: number };
type Polyline = { pts: Pt[]; w: number };

// Strike is serialisable — no canvas references here.
type Strike = {
  id: number;
  ageSec: number;
  lifeSec: number;
  lines: Polyline[];
  hue: number;
};

const MAX_LINES = 48;

/**
 * Recursive midpoint-displacement bolt builder (normalised [0..1] coords).
 * The CALLER pushes the start point into trunkPts before calling.
 * This function only appends END-side points — no duplicates at joints.
 */
function buildBolt(
  x0: number, y0: number,
  x1: number, y1: number,
  depth: number,
  s: number,
  chaos: number,
  branchP: number,
  weight: number,
  trunkPts: Pt[],
  extra: Polyline[],
): number {
  if (depth <= 0) {
    trunkPts.push({ x: x1, y: y1 });
    return s;
  }

  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const inv = 1 / (len || 1);
  const px = -dy * inv;
  const py = dx * inv;

  let r = lcgf(s); s = r.s;
  const offset = (r.v - 0.5) * chaos * len;
  const mpx = (x0 + x1) * 0.5 + px * offset;
  const mpy = (y0 + y1) * 0.5 + py * offset;

  // Decide branching before recursion so RNG sequence is deterministic.
  // depth >= 3 prevents tiny "hair" branches at the finest recursion levels.
  let doBranch = false;
  let bx = 0, by = 0;
  if (depth >= 2 && extra.length < MAX_LINES) {
    r = lcgf(s); s = r.s;
    if (r.v < branchP) {
      doBranch = true;
      r = lcgf(s); s = r.s;
      const ang = Math.atan2(dy, dx) + (r.v - 0.5) * Math.PI * 0.85;
      r = lcgf(s); s = r.s;
      bx = mpx + Math.cos(ang) * len * (0.2 + r.v * 0.5);
      by = mpy + Math.sin(ang) * len * (0.2 + r.v * 0.5);
    }
  }

  // Reduce branchP per trunk level so finer segments branch less.
  const nextBranchP = branchP * 0.72;
  s = buildBolt(x0, y0, mpx, mpy, depth - 1, s, chaos * 0.62, nextBranchP, weight, trunkPts, extra);
  s = buildBolt(mpx, mpy, x1, y1, depth - 1, s, chaos * 0.62, nextBranchP, weight, trunkPts, extra);

  if (doBranch) {
    const branchPts: Pt[] = [{ x: mpx, y: mpy }];
    s = buildBolt(
      mpx, mpy, bx, by,
      Math.max(0, depth - 1), s,
      chaos * 0.55, branchP * 0.55,
      weight * 0.38,
      branchPts, extra,
    );
    if (branchPts.length > 1) extra.push({ pts: branchPts, w: weight * 0.38 });
  }

  return s;
}

/** Render a strike's polylines onto an offscreen canvas at full brightness. */
function renderStrike(
  lines: Polyline[],
  color: string,
  lineWidth: number,
  glow: number,
  w: number,
  h: number,
): CanvasLike {
  const canvas = createOffscreenCanvas(w, h);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctx = canvas.getContext('2d') as any;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const resScale = Math.min(w, h) / 1080;
  lineWidth *= resScale;
  glow *= resScale;

  for (const line of lines) {
    if (line.pts.length < 2) continue;
    const wt = line.w;

    ctx.beginPath();
    ctx.moveTo(line.pts[0].x * w, line.pts[0].y * h);
    for (let i = 1; i < line.pts.length; i++) {
      ctx.lineTo(line.pts[i].x * w, line.pts[i].y * h);
    }

    // Coloured channel + glow via shadowBlur.
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth * wt * 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow * wt;
    ctx.globalAlpha = 0.75 + wt * 0.25;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // White-hot core.
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = lineWidth * wt * 0.65;
    ctx.globalAlpha = 0.55 + wt * 0.45;
    ctx.stroke();
  }

  return canvas;
}

export class LightningEffect extends BaseEffect {
  readonly name = 'Lightning';

  private strikes: Strike[] = [];
  private prevActive = false;
  private strikeCount = 0;
  private baseSeed = 0x1A2B3C4D;

  // Offscreen canvas cache — not serialised; rebuilt automatically on first draw.
  private canvases = new Map<number, { c: CanvasLike; w: number; h: number }>();

  override reseedFromLayerKey(key: string): void {
    this.baseSeed = layerKeyToSeed32(key);
  }

  override getState(): EffectState {
    return {
      strikes: this.strikes.map(s => ({
        id: s.id,
        ageSec: s.ageSec,
        lifeSec: s.lifeSec,
        hue: s.hue,
        lines: s.lines.map(l => ({ w: l.w, pts: l.pts.map(p => ({ ...p })) })),
      })),
      prevActive: this.prevActive,
      strikeCount: this.strikeCount,
      baseSeed: this.baseSeed,
    };
  }

  override setState(state: EffectState): void {
    if (Array.isArray(state.strikes)) this.strikes = state.strikes as Strike[];
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.strikeCount === 'number') this.strikeCount = state.strikeCount;
    if (typeof state.baseSeed === 'number') this.baseSeed = state.baseSeed;
    this.canvases.clear();
  }

  private resolveParams(params: EffectParams) {
    const userSeed = numParam(params, 'seed', 0) >>> 0;
    return {
      effectiveSeed: userSeed === 0
        ? this.baseSeed
        : (this.baseSeed ^ userSeed) >>> 0,
      boltCount:  clamp(Math.round(numParam(params, 'boltCount', 1)), 1, 8),
      lifeSec:    clamp(numParam(params, 'lifeSec', 0.55), 0.05, 3.0),
      chaos:      clamp(numParam(params, 'chaos', 1.0), 0.1, 2.5),
      branchP:    clamp(numParam(params, 'branchP', 0.35), 0, 0.95),
      depth:      clamp(Math.round(numParam(params, 'depth', 5)), 2, 7),
      lineWidth:  clamp(numParam(params, 'lineWidth', 3), 0.5, 20),
      glow:       clamp(numParam(params, 'glow', 20), 0, 60),
      sources:    (params.crossingSources as number[] | undefined) ?? [],
    };
  }

  private spawn(p: ReturnType<LightningEffect['resolveParams']>, width: number, height: number): void {
    const strikeSeed = lcg(((p.effectiveSeed + this.strikeCount * 2654435761) >>> 0));
    this.strikeCount++;

    let s = strikeSeed;
    let r = lcgf(s); s = r.s;
    const x0 = 0.12 + r.v * 0.76;
    r = lcgf(s); s = r.s;
    const y0 = r.v * 0.06;
    r = lcgf(s); s = r.s;
    const x1 = 0.06 + r.v * 0.88;
    r = lcgf(s); s = r.s;
    const y1 = 0.84 + r.v * 0.13;
    r = lcgf(s); s = r.s;
    const hue = r.v;

    // Build the bolt in real pixel space so the midpoint-displacement chaos/branching
    // is isotropic — otherwise a portrait canvas (width << height) squashes the zigzag
    // horizontally, since dx/dy would be compared as equal normalised units.
    const w = width || 1;
    const h = height || 1;
    const trunkPts: Pt[] = [{ x: x0 * w, y: y0 * h }];
    const extraLines: Polyline[] = [];
    buildBolt(x0 * w, y0 * h, x1 * w, y1 * h, p.depth, s, p.chaos, p.branchP, 1.0, trunkPts, extraLines);

    // Normalise back to [0..1] for storage/rendering (renderStrike multiplies by w/h again).
    for (const pt of trunkPts) { pt.x /= w; pt.y /= h; }
    for (const line of extraLines) {
      for (const pt of line.pts) { pt.x /= w; pt.y /= h; }
    }

    const lines: Polyline[] = [{ pts: trunkPts, w: 1.0 }, ...extraLines];
    const id = this.strikeCount;
    this.strikes.push({ id, ageSec: 0, lifeSec: p.lifeSec, lines, hue });
  }

  private step(dt: number, data: AudioData, p: ReturnType<LightningEffect['resolveParams']>, width: number, height: number): void {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      this.strikes[i].ageSec += dt;
      if (this.strikes[i].ageSec >= this.strikes[i].lifeSec) {
        this.canvases.delete(this.strikes[i].id);
        this.strikes.splice(i, 1);
      }
    }
    const { active } = resolveCrossings(data, p.sources);
    if (active && !this.prevActive) {
      for (let i = 0; i < p.boltCount; i++) this.spawn(p, width, height);
    }
    this.prevActive = active;
  }

  override tick(data: AudioData, w: number, h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}), w, h);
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
    this.step(dt, data, p, width, height);

    if (this.strikes.length === 0) return;

    const colors = palette.length > 0 ? palette : ['#80b8ff'];

    ctx.save();

    // The strike bake is a full-frame offscreen canvas — sizing it off the logical
    // (1080p-equivalent) width/height like the rest of this method would cap the bolt's raster
    // detail at 1080p-equivalent regardless of real output resolution, going soft on 4K exports
    // where it used to bake at native resolution. __resScale (injected by the engines' generator
    // dispatch) recovers the real dimensions for the bake; falls back to 1 (treat width/height as
    // real) for any caller that doesn't go through that dispatch.
    const resScaleForBake = typeof params.__resScale === 'number' ? params.__resScale : 1;
    const realW = width * resScaleForBake;
    const realH = height * resScaleForBake;

    for (const strike of this.strikes) {
      const t = strike.ageSec / strike.lifeSec;
      const flashEnd = 0.08;
      const raw = t < flashEnd
        ? 1.0
        : Math.max(0, 1 - (t - flashEnd) / (1 - flashEnd));
      // Cube curve: fast bright flash, quick clean tail.
      const env = raw * raw * raw;
      if (env < 0.008) continue;

      // Get or rebuild the offscreen bitmap for this strike, keyed on the REAL bake resolution.
      let cached = this.canvases.get(strike.id);
      if (!cached || cached.w !== realW || cached.h !== realH) {
        const cidx = Math.min(Math.floor(strike.hue * colors.length), colors.length - 1);
        const c = renderStrike(strike.lines, colors[cidx], p.lineWidth, p.glow, realW, realH);
        cached = { c, w: realW, h: realH };
        this.canvases.set(strike.id, cached);
      }

      // The entire bolt — trunk, branches, and glow — fades as one unified image. Destination
      // size is explicit (logical width/height) rather than the image's own natural size, so the
      // active ctx.scale() transform maps the real-resolution bake back to fill the real canvas
      // instead of reinterpreting its real pixel dimensions as already-scaled user-space units.
      ctx.globalAlpha = env;
      ctx.globalCompositeOperation = 'lighter';
      (ctx as unknown as CanvasRenderingContext2D).drawImage(cached.c as unknown as HTMLCanvasElement, 0, 0, width, height);
    }

    ctx.restore();
  }
}

export const lightningEffectDefinition = {
  ctor: LightningEffect,
  icon: '⚡',
  label: { en: 'Lightning', ru: 'Молния' },
  category: 'weather',
  fullscreen: true,
  audioBias: { bassBoost: 0.5, trebleBoost: 1.5, speed: 1.0 },
  stateful: true,
  params: {
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: 'Сид' },
      default: 0,
      min: 0,
      max: 999999,
      step: 1,
      ui: 'input',
    },
    boltCount: {
      type: 'number',
      label: { en: 'Bolts per Strike', ru: 'Молний за удар' },
      default: 1,
      min: 1,
      max: 8,
      step: 1,
    },
    lifeSec: {
      type: 'number',
      label: { en: 'Lifetime (s)', ru: 'Длительность (с)' },
      default: 0.55,
      min: 0.05,
      max: 3.0,
      step: 0.05,
    },
    depth: {
      type: 'number',
      label: { en: 'Detail', ru: 'Детализация' },
      default: 7,
      min: 2,
      max: 7,
      step: 1,
    },
    chaos: {
      type: 'number',
      label: { en: 'Chaos', ru: 'Хаос' },
      default: 1.0,
      min: 0.1,
      max: 2.5,
      step: 0.05,
    },
    branchP: {
      type: 'number',
      label: { en: 'Branching', ru: 'Ветвление' },
      default: 0.95,
      min: 0,
      max: 0.95,
      step: 0.05,
    },
    lineWidth: {
      type: 'number',
      label: { en: 'Width', ru: 'Толщина' },
      default: 3,
      min: 0.5,
      max: 20,
      step: 0.5,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 20,
      min: 0,
      max: 60,
      step: 1,
    },
  },
} satisfies EffectDefinition;
