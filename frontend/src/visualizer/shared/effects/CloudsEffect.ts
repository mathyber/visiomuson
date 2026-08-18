import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { layerKeyToSeed32 } from './layerInstanceSeed.js';

function lcg(s: number): number { return ((1664525 * (s >>> 0) + 1013904223) >>> 0); }
function lcgf(s: number): { v: number; s: number } { const n = lcg(s); return { v: n / 0x100000000, s: n }; }
function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key]; return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  return [200, 220, 255];
}

type Puff = { ox: number; oy: number; r: number };

type Cloud = {
  cx: number;       // [−0.15 .. 1.2], normalised
  cy: number;       // [0 .. 1]
  scale: number;    // size multiplier
  baseAlpha: number;
  speed: number;    // normalised units per second
  vy: number;       // slow vertical drift
  colorIdx: number;
  puffs: Puff[];
};

function makePuffs(seed: number): Puff[] {
  let s = seed;
  const puffs: Puff[] = [{ ox: 0, oy: 0, r: 1.0 }];
  let r = lcgf(s); s = r.s;
  const n = 5 + Math.floor(r.v * 5);
  for (let i = 0; i < n; i++) {
    r = lcgf(s); s = r.s; const ang = r.v * Math.PI * 2;
    r = lcgf(s); s = r.s; const dist = 0.2 + r.v * 0.7;
    r = lcgf(s); s = r.s; const pr  = 0.4 + r.v * 0.55;
    puffs.push({ ox: Math.cos(ang) * dist, oy: Math.sin(ang) * dist * 0.42, r: pr });
  }
  return puffs;
}

function spawnCloud(baseSeed: number, idx: number, cx?: number): Cloud {
  let s = lcg((baseSeed ^ (idx * 2246822519 + 1234567)) >>> 0);
  let r = lcgf(s); s = r.s;
  const x = cx !== undefined ? cx : r.v;
  r = lcgf(s); s = r.s; const cy        = 0.06 + r.v * 0.82;
  r = lcgf(s); s = r.s; const scale     = 0.5  + r.v * 1.3;
  r = lcgf(s); s = r.s; const baseAlpha = 0.28 + r.v * 0.52;
  r = lcgf(s); s = r.s; const speed     = 0.025 + r.v * 0.065;
  r = lcgf(s); s = r.s; const vy        = (r.v - 0.5) * 0.007;
  r = lcgf(s); s = r.s; const colorIdx  = Math.floor(r.v * 1000);
  return { cx: x, cy, scale, baseAlpha, speed, vy, colorIdx, puffs: makePuffs(s) };
}

export class CloudsEffect extends BaseEffect {
  readonly name = 'Clouds';

  private clouds: Cloud[] = [];
  private baseSeed = 0x3C7A2F1B;
  private spawnCount = 0;

  override reseedFromLayerKey(key: string): void {
    this.baseSeed = layerKeyToSeed32(key);
  }

  override getState(): EffectState {
    return {
      clouds: this.clouds.map(c => ({ ...c, puffs: c.puffs.map(p => ({ ...p })) })),
      baseSeed: this.baseSeed,
      spawnCount: this.spawnCount,
    };
  }

  override setState(state: EffectState): void {
    if (Array.isArray(state.clouds)) this.clouds = state.clouds as Cloud[];
    if (typeof state.baseSeed   === 'number') this.baseSeed   = state.baseSeed;
    if (typeof state.spawnCount === 'number') this.spawnCount = state.spawnCount;
  }

  private resolveParams(params: EffectParams) {
    return {
      count:      clamp(Math.round(numParam(params, 'count', 20)), 1, 50),
      speed:      clamp(numParam(params, 'speed', 0.5), 0, 3.0),
      size:       clamp(numParam(params, 'size', 0.95), 0.2, 3.0),
      audioReact: clamp(numParam(params, 'audioReact', 0.4), 0, 1.0),
      lift:       clamp(numParam(params, 'lift', 0), 0, 1.0),
    };
  }

  private step(dt: number, p: ReturnType<CloudsEffect['resolveParams']>): void {
    // Add clouds: first batch spreads across canvas, later ones spawn from left.
    while (this.clouds.length < p.count) {
      const cx = this.spawnCount < p.count ? undefined : -0.15;
      this.clouds.push(spawnCloud(this.baseSeed, this.spawnCount++, cx));
    }
    while (this.clouds.length > p.count) this.clouds.pop();

    const speedMult = p.speed * dt;
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.cx += c.speed * speedMult;
      c.cy = clamp(c.cy + c.vy * dt, 0, 1);
      if (c.cx > 1.2) {
        const prev = this.clouds[i];
        this.clouds[i] = spawnCloud(this.baseSeed, this.spawnCount++, -0.15);
        this.clouds[i].cy = prev.cy; // preserve row to avoid bunching
      }
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime ?? 1 / 30, 1 / 240, 0.2);
    this.step(dt, this.resolveParams(params ?? {}));
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime ?? 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, p);

    if (this.clouds.length === 0) return;

    const colors = palette.length > 0 ? palette : ['#c8d8ff'];
    const audioBoost = 1 + p.audioReact * (data.energySmoothed * 0.3 + data.bass * 0.35);

    ctx.save();

    for (const cloud of this.clouds) {
      const color = colors[cloud.colorIdx % colors.length];
      const [r, g, b] = hexRgb(color);

      // Edge fade: soft fade in/out as cloud enters/exits canvas bounds.
      const edgeFade = cloud.cx < 0
        ? clamp(1 + cloud.cx / 0.15, 0, 1)
        : cloud.cx > 1
          ? clamp(1 - (cloud.cx - 1) / 0.2, 0, 1)
          : 1;
      const alpha = clamp(cloud.baseAlpha * edgeFade * audioBoost, 0, 1);
      if (alpha < 0.01) continue;

      const rx = cloud.scale * p.size * width  * 0.16;
      const ry = rx * 0.42; // clouds are wider than tall
      const cx = cloud.cx * width;
      // lift compresses the whole band toward the top edge, so raised clouds
      // never need to be pushed past the bottom edge (which Layer transform would clip).
      const cy = cloud.cy * (1 - p.lift) * height;

      for (const puff of cloud.puffs) {
        const px = cx + puff.ox * rx;
        const py = cy + puff.oy * ry;
        const pr = puff.r * rx;

        const grad = ctx.createRadialGradient(px, py, 0, px, py, pr);
        grad.addColorStop(0,    `rgba(${r},${g},${b},${(alpha * 0.85).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${r},${g},${b},${(alpha * 0.45).toFixed(3)})`);
        grad.addColorStop(1,    `rgba(${r},${g},${b},0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const cloudsEffectDefinition = {
  ctor: CloudsEffect,
  icon: '☁',
  label: { en: 'Clouds', ru: 'Тучи' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 0, speed: 0.3 },
  stateful: true,
  defaultPalette: 'mono',
  params: {
    count: {
      type: 'number',
      label: { en: 'Count', ru: 'Количество' },
      default: 20,
      min: 1,
      max: 50,
      step: 1,
    },
    speed: {
      type: 'number',
      label: { en: 'Speed', ru: 'Скорость' },
      default: 0.5,
      min: 0,
      max: 3.0,
      step: 0.05,
    },
    size: {
      type: 'number',
      label: { en: 'Size', ru: 'Размер' },
      default: 0.95,
      min: 0.2,
      max: 3.0,
      step: 0.05,
    },
    audioReact: {
      type: 'number',
      label: { en: 'Audio React', ru: 'Реакция на звук' },
      default: 0.4,
      min: 0,
      max: 1.0,
      step: 0.05,
    },
    lift: {
      type: 'number',
      label: { en: 'Lift', ru: 'Подъём' },
      default: 0,
      min: 0,
      max: 1.0,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
