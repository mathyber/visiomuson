import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

// Average lifetime a real scratch/speck stays visible before the "reel" moves on — kept short
// so both read as a flicker rather than a static decal sitting on top of the frame.
const SCRATCH_LIFE_MIN = 0.05;
const SCRATCH_LIFE_MAX = 0.22;
const SPECK_LIFE_MIN = 0.04;
const SPECK_LIFE_MAX = 0.14;
const SCRATCH_INTERVAL_BASE = 0.35;
const SPECK_INTERVAL_BASE = 0.05;

type Scratch = {
  xFrac: number;
  angleDeg: number;
  y0Frac: number;
  y1Frac: number;
  widthPx: number;
  light: boolean;
  ageSec: number;
  lifeSec: number;
  jitterSeed: number;
};

type Speck = {
  xFrac: number;
  yFrac: number;
  radiusPx: number;
  hair: boolean;
  hairAngleDeg: number;
  hairLenPx: number;
  light: boolean;
  ageSec: number;
  lifeSec: number;
};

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

function spawnScratch(rng: () => number): Scratch {
  const y0 = rng() * 0.6;
  const span = 0.15 + rng() * 0.7;
  return {
    xFrac: rng(),
    angleDeg: (rng() - 0.5) * 6,
    y0Frac: y0,
    y1Frac: Math.min(1, y0 + span),
    widthPx: 0.6 + rng() * 1.4,
    light: rng() < 0.7,
    ageSec: 0,
    lifeSec: SCRATCH_LIFE_MIN + rng() * (SCRATCH_LIFE_MAX - SCRATCH_LIFE_MIN),
    jitterSeed: rng() * 1000,
  };
}

function spawnSpeck(rng: () => number): Speck {
  return {
    xFrac: rng(),
    yFrac: rng(),
    radiusPx: 0.8 + rng() * 2.2,
    hair: rng() < 0.35,
    hairAngleDeg: rng() * 360,
    hairLenPx: 4 + rng() * 14,
    light: rng() < 0.4,
    ageSec: 0,
    lifeSec: SPECK_LIFE_MIN + rng() * (SPECK_LIFE_MAX - SPECK_LIFE_MIN),
  };
}

export class DustScratchesEffect extends BaseEffect {
  readonly name = 'Dust & Scratches';

  private scratches: Scratch[] = [];
  private specks: Speck[] = [];
  private scratchTimer = 0;
  private speckTimer = 0;
  private prevActive = false;

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      density: clamp01(numParam(params, 'density', 0.5)),
      scratchOpacity: clamp01(numParam(params, 'scratchOpacity', 0.5)),
      dustOpacity: clamp01(numParam(params, 'dustOpacity', 0.45)),
      audioReactive: typeof params.audioReactive === 'boolean' ? params.audioReactive : true,
    };
  }

  private maxScratches(density: number): number {
    return clamp(Math.round(1 + density * 9), 1, 12);
  }

  private maxSpecks(density: number): number {
    return clamp(Math.round(2 + density * 30), 2, 40);
  }

  private step(dt: number, data: AudioData, p: ReturnType<DustScratchesEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.audioReactive && active && !this.prevActive) {
      const burstScratches = 1 + Math.floor(p.density * 3);
      const burstSpecks = 3 + Math.floor(p.density * 8);
      for (let i = 0; i < burstScratches; i++) this.scratches.push(spawnScratch(this.rng.bind(this)));
      for (let i = 0; i < burstSpecks; i++) this.specks.push(spawnSpeck(this.rng.bind(this)));
    }
    this.prevActive = active;

    // Treble/air drive the flicker rate — brighter high end means more frequent pops, not just louder ones.
    const trebleBoost = p.audioReactive ? clamp(0.6 + data.treble * 1.8, 0.5, 2.6) : 1;

    this.scratchTimer -= dt * trebleBoost;
    if (this.scratchTimer <= 0 && this.scratches.length < this.maxScratches(p.density)) {
      this.scratches.push(spawnScratch(this.rng.bind(this)));
      this.scratchTimer = (SCRATCH_INTERVAL_BASE / Math.max(0.2, p.density)) * (0.6 + this.rng() * 0.8);
    }

    this.speckTimer -= dt * trebleBoost;
    if (this.speckTimer <= 0 && this.specks.length < this.maxSpecks(p.density)) {
      this.specks.push(spawnSpeck(this.rng.bind(this)));
      this.speckTimer = (SPECK_INTERVAL_BASE / Math.max(0.2, p.density)) * (0.5 + this.rng() * 0.7);
    }

    for (let i = this.scratches.length - 1; i >= 0; i--) {
      this.scratches[i].ageSec += dt;
      if (this.scratches[i].ageSec >= this.scratches[i].lifeSec) this.scratches.splice(i, 1);
    }
    for (let i = this.specks.length - 1; i >= 0; i--) {
      this.specks[i].ageSec += dt;
      if (this.specks[i].ageSec >= this.specks[i].lifeSec) this.specks.splice(i, 1);
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      scratches: this.scratches.map((s) => ({ ...s })),
      specks: this.specks.map((d) => ({ ...d })),
      scratchTimer: this.scratchTimer,
      speckTimer: this.speckTimer,
      prevActive: this.prevActive,
    };
  }

  override setState(state: EffectState): void {
    const rawScratches = state.scratches;
    if (Array.isArray(rawScratches)) {
      this.scratches = rawScratches.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const lifeSec = typeof o.lifeSec === 'number' ? clamp(o.lifeSec, 0.01, 1) : SCRATCH_LIFE_MIN;
        const ageSec = typeof o.ageSec === 'number' ? o.ageSec : 0;
        if (ageSec >= lifeSec) return [];
        return [{
          xFrac: typeof o.xFrac === 'number' ? clamp01(o.xFrac) : 0,
          angleDeg: typeof o.angleDeg === 'number' ? o.angleDeg : 0,
          y0Frac: typeof o.y0Frac === 'number' ? clamp01(o.y0Frac) : 0,
          y1Frac: typeof o.y1Frac === 'number' ? clamp01(o.y1Frac) : 1,
          widthPx: typeof o.widthPx === 'number' ? clamp(o.widthPx, 0.1, 8) : 1,
          light: typeof o.light === 'boolean' ? o.light : true,
          ageSec,
          lifeSec,
          jitterSeed: typeof o.jitterSeed === 'number' ? o.jitterSeed : 0,
        }];
      });
    }
    const rawSpecks = state.specks;
    if (Array.isArray(rawSpecks)) {
      this.specks = rawSpecks.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const lifeSec = typeof o.lifeSec === 'number' ? clamp(o.lifeSec, 0.01, 1) : SPECK_LIFE_MIN;
        const ageSec = typeof o.ageSec === 'number' ? o.ageSec : 0;
        if (ageSec >= lifeSec) return [];
        return [{
          xFrac: typeof o.xFrac === 'number' ? clamp01(o.xFrac) : 0,
          yFrac: typeof o.yFrac === 'number' ? clamp01(o.yFrac) : 0,
          radiusPx: typeof o.radiusPx === 'number' ? clamp(o.radiusPx, 0.1, 12) : 1,
          hair: typeof o.hair === 'boolean' ? o.hair : false,
          hairAngleDeg: typeof o.hairAngleDeg === 'number' ? o.hairAngleDeg : 0,
          hairLenPx: typeof o.hairLenPx === 'number' ? clamp(o.hairLenPx, 0, 40) : 4,
          light: typeof o.light === 'boolean' ? o.light : false,
          ageSec,
          lifeSec,
        }];
      });
    }
    if (typeof state.scratchTimer === 'number') this.scratchTimer = state.scratchTimer;
    if (typeof state.speckTimer === 'number') this.speckTimer = state.speckTimer;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, p);

    const refScale = Math.min(width, height) / 1080;

    ctx.save();

    for (const s of this.scratches) {
      const t = clamp01(s.ageSec / s.lifeSec);
      const env = Math.pow(1 - t, 0.5);
      if (env < 0.02) continue;

      const jitterX = Math.sin(s.ageSec * 40 + s.jitterSeed) * 0.0015 * width;
      const x = s.xFrac * width + jitterX;
      const y0 = s.y0Frac * height;
      const y1 = s.y1Frac * height;
      const midY = (y0 + y1) / 2;
      const alpha = p.scratchOpacity * env;

      ctx.save();
      ctx.translate(x, midY);
      ctx.rotate((s.angleDeg * Math.PI) / 180);
      ctx.translate(-x, -midY);
      ctx.globalCompositeOperation = s.light ? 'screen' : 'multiply';
      ctx.strokeStyle = s.light ? `rgba(255,255,255,${alpha})` : `rgba(12,12,12,${alpha})`;
      ctx.lineWidth = Math.max(0.5, s.widthPx * refScale);
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
      ctx.stroke();
      ctx.restore();
    }

    for (const d of this.specks) {
      const t = clamp01(d.ageSec / d.lifeSec);
      const env = Math.pow(1 - t, 0.5);
      if (env < 0.02) continue;

      const x = d.xFrac * width;
      const y = d.yFrac * height;
      const alpha = p.dustOpacity * env;
      const color = d.light ? `rgba(255,255,255,${alpha})` : `rgba(8,8,8,${alpha})`;
      ctx.globalCompositeOperation = d.light ? 'screen' : 'multiply';

      if (d.hair) {
        const len = d.hairLenPx * refScale;
        const ang = (d.hairAngleDeg * Math.PI) / 180;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(0.5, d.radiusPx * refScale * 0.6);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.5, d.radiusPx * refScale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const dustScratchesEffectDefinition = {
  ctor: DustScratchesEffect,
  icon: '┆',
  label: { en: 'Dust & Scratches', ru: 'Пыль и царапины' },
  category: 'overlay',
  fullscreen: true,
  audioBias: { bassBoost: 0.8, trebleBoost: 1.5, speed: 1.1 },
  stateful: true,
  defaultPalette: 'mono',
  params: {
    density: {
      type: 'number',
      label: { en: 'Density', ru: 'Плотность' },
      default: 0.5,
      min: 0,
      max: 1,
      step: 0.05,
    },
    scratchOpacity: {
      type: 'number',
      label: { en: 'Scratch opacity', ru: 'Яркость царапин' },
      default: 0.5,
      min: 0,
      max: 1,
      step: 0.02,
    },
    dustOpacity: {
      type: 'number',
      label: { en: 'Dust opacity', ru: 'Яркость пыли' },
      default: 0.45,
      min: 0,
      max: 1,
      step: 0.02,
    },
    audioReactive: {
      type: 'boolean',
      label: { en: 'Audio reactive', ru: 'Реакция на звук' },
      default: true,
    },
  },
} satisfies EffectDefinition;
