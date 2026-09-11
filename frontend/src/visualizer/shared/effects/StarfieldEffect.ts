import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Stars live in a normalised [-1..1] direction space with depth `z` (1 = far, ~0 = past camera),
// so the simulation itself is resolution-independent — only the screen projection in draw()
// depends on width/height.
type Star = {
  x: number;
  y: number;
  z: number;
  speedJitter: number;
  colorSeed: number;
  hasPrev: boolean;
  prevScreenX: number;
  prevScreenY: number;
};

const TWO_PI = Math.PI * 2;
const Z_FAR = 1;
const Z_NEAR = 0.02;
const INITIAL_Z_MIN = 0.03;
const BASE_RATE = 0.33; // z units/sec at baseSpeed=1, no audio boost — ~3s far-to-near cruise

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

function spawnStar(rng: () => number, initial: boolean): Star {
  const angle = rng() * TWO_PI;
  const rUnit = 0.05 + rng() * 0.35;
  return {
    x: Math.cos(angle) * rUnit,
    y: Math.sin(angle) * rUnit,
    z: initial ? INITIAL_Z_MIN + rng() * (Z_FAR - INITIAL_Z_MIN) : Z_FAR,
    speedJitter: 0.85 + rng() * 0.3,
    colorSeed: Math.floor(rng() * 1000),
    hasPrev: false,
    prevScreenX: 0,
    prevScreenY: 0,
  };
}

export class StarfieldEffect extends BaseEffect {
  readonly name = 'Starfield';

  private stars: Star[] = [];
  private prevActive = false;
  private warpAmt = 0; // decaying hyperspace-jump boost, 0..1

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      starCount: clamp(Math.round(numParam(params, 'starCount', 220)), 60, 500),
      baseSpeed: clamp(numParam(params, 'baseSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.8), 0, 2),
      warpOnHits: typeof params.warpOnHits === 'boolean' ? params.warpOnHits : true,
      warpStrength: clamp(numParam(params, 'warpStrength', 2.5), 1, 6),
      starSize: clamp(numParam(params, 'starSize', 1), 0.3, 3),
      trails: typeof params.trails === 'boolean' ? params.trails : true,
    };
  }

  private ensureStarCount(target: number): void {
    const rng = this.rng.bind(this);
    while (this.stars.length < target) this.stars.push(spawnStar(rng, true));
    while (this.stars.length > target) this.stars.pop();
  }

  private step(dt: number, data: AudioData, p: ReturnType<StarfieldEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.warpOnHits && active && !this.prevActive) this.warpAmt = 1;
    this.prevActive = active;
    this.warpAmt *= Math.exp(-2.2 * dt);

    this.ensureStarCount(p.starCount);

    const audioMul = clamp(1 + ((data.energySmoothed ?? 0) - 0.3) * p.audioSpeedBoost, 0.3, 3);
    const warpMul = 1 + this.warpAmt * (p.warpStrength - 1);
    const rate = p.baseSpeed * BASE_RATE * audioMul * warpMul;
    const rng = this.rng.bind(this);

    for (const star of this.stars) {
      star.z -= rate * star.speedJitter * dt;
      if (star.z <= Z_NEAR) {
        Object.assign(star, spawnStar(rng, false));
      }
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      stars: this.stars.map((s) => ({ ...s })),
      prevActive: this.prevActive,
      warpAmt: this.warpAmt,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.stars;
    if (Array.isArray(raw)) {
      this.stars = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          z: typeof o.z === 'number' ? clamp(o.z, 0.001, Z_FAR) : Z_FAR,
          speedJitter: typeof o.speedJitter === 'number' ? clamp(o.speedJitter, 0.5, 2) : 1,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          hasPrev: typeof o.hasPrev === 'boolean' ? o.hasPrev : false,
          prevScreenX: typeof o.prevScreenX === 'number' ? o.prevScreenX : 0,
          prevScreenY: typeof o.prevScreenY === 'number' ? o.prevScreenY : 0,
        }];
      });
    }
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.warpAmt === 'number') this.warpAmt = clamp01(state.warpAmt);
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

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const projectionScale = minDim * 0.5;
    const resScale = minDim / 1080;
    const fallback = '#dbe9ff';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const star of this.stars) {
      const effZ = Math.max(star.z, 0.006);
      const screenX = cx + (star.x / effZ) * projectionScale;
      const screenY = cy + (star.y / effZ) * projectionScale;
      const proximity = clamp01(1 - effZ);
      const size = p.starSize * (0.6 + proximity * 3.2) * resScale;
      const alpha = clamp(0.25 + proximity * 0.75, 0, 1);
      const color = getPaletteColor(palette, star.colorSeed, fallback);

      if (p.trails && star.hasPrev) {
        ctx.strokeStyle = toRgba(color, alpha * 0.85);
        ctx.lineWidth = Math.max(0.6, size * 0.55);
        ctx.beginPath();
        ctx.moveTo(star.prevScreenX, star.prevScreenY);
        ctx.lineTo(screenX, screenY);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.fillStyle = toRgba(color, alpha);
        ctx.arc(screenX, screenY, Math.max(0.5, size * 0.5), 0, TWO_PI);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.fillStyle = toRgba('#ffffff', alpha * 0.9);
      ctx.arc(screenX, screenY, Math.max(0.4, size * 0.32), 0, TWO_PI);
      ctx.fill();

      star.prevScreenX = screenX;
      star.prevScreenY = screenY;
      star.hasPrev = true;
    }

    ctx.restore();
  }
}

export const starfieldEffectDefinition = {
  ctor: StarfieldEffect,
  icon: '✧',
  label: { en: 'Starfield / Warp', ru: 'Звёздное поле' },
  category: 'perspective',
  fullscreen: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 0.6, speed: 1.0 },
  stateful: true,
  params: {
    starCount: {
      type: 'number',
      label: { en: 'Stars', ru: 'Звёзд' },
      default: 220,
      min: 60,
      max: 500,
      step: 10,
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
      default: 0.8,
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
      default: 2.5,
      min: 1,
      max: 6,
      step: 0.1,
    },
    starSize: {
      type: 'number',
      label: { en: 'Star size', ru: 'Размер звёзд' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
    trails: {
      type: 'boolean',
      label: { en: 'Motion trails', ru: 'Шлейфы' },
      default: true,
    },
  },
} satisfies EffectDefinition;
