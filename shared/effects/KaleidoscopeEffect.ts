import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Classic kaleidoscope: a handful of glass "shards" drift and bounce inside a single
// wedge, spinning on their own axis. That one wedge is then replicated around the
// circle with alternating mirroring (like looking down a mirrored tube) — distinct
// from MandalaEffect's smooth spectrum rings/waveform petals, this is chunky faceted
// polygons that slowly shift and tumble.
type Shard = {
  angle: number; // 0..wedgeAngle, position within the base wedge
  radius: number; // 0..1 fraction of maxR
  rot: number; // self-spin
  rotSpeed: number;
  angleDriftSpeed: number;
  radiusDriftSpeed: number;
  size: number;
  colorSeed: number;
  sides: 3 | 4;
};

const TWO_PI = Math.PI * 2;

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

function spawnShard(rng: () => number, wedgeAngle: number): Shard {
  return {
    angle: rng() * wedgeAngle,
    radius: 0.15 + rng() * 0.7,
    rot: rng() * TWO_PI,
    rotSpeed: (rng() - 0.5) * 2,
    angleDriftSpeed: (rng() - 0.5) * 0.6,
    radiusDriftSpeed: (rng() - 0.5) * 0.25,
    size: 0.5 + rng() * 1,
    colorSeed: Math.floor(rng() * 1000),
    sides: rng() < 0.5 ? 3 : 4,
  };
}

export class KaleidoscopeEffect extends BaseEffect {
  readonly name = 'Kaleidoscope';

  private shards: Shard[] = [];
  private phase = 0;
  private prevActive = false;
  private pulse = 0; // decaying beat-triggered kick, 0..1

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      folds: clamp(Math.round(numParam(params, 'folds', 8)), 4, 16),
      shardCount: clamp(Math.round(numParam(params, 'shardCount', 12)), 3, 30),
      shardSize: clamp(numParam(params, 'shardSize', 1), 0.3, 3),
      driftSpeed: clamp(numParam(params, 'driftSpeed', 1), 0, 3),
      reactivity: clamp(numParam(params, 'reactivity', 1), 0, 2),
      rotationSpeed: clamp(numParam(params, 'rotationSpeed', 0.4), 0, 2),
    };
  }

  private ensureShardCount(target: number, wedgeAngle: number): void {
    const rng = this.rng.bind(this);
    while (this.shards.length < target) this.shards.push(spawnShard(rng, wedgeAngle));
    while (this.shards.length > target) this.shards.pop();
  }

  private step(dt: number, data: AudioData, p: ReturnType<KaleidoscopeEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (active && !this.prevActive) this.pulse = 1;
    this.prevActive = active;
    this.pulse *= Math.exp(-4 * dt);

    const wedgeAngle = TWO_PI / p.folds;
    this.ensureShardCount(p.shardCount, wedgeAngle);

    const energy = clamp01(data.energySmoothed ?? 0);
    this.phase += dt * p.rotationSpeed * (0.12 + energy * 0.2 + this.pulse * 0.25);

    for (const shard of this.shards) {
      shard.angle += shard.angleDriftSpeed * p.driftSpeed * dt;
      if (shard.angle < 0) {
        shard.angle = 0;
        shard.angleDriftSpeed *= -1;
      } else if (shard.angle > wedgeAngle) {
        shard.angle = wedgeAngle;
        shard.angleDriftSpeed *= -1;
      }

      shard.radius += shard.radiusDriftSpeed * p.driftSpeed * dt;
      if (shard.radius < 0.12) {
        shard.radius = 0.12;
        shard.radiusDriftSpeed *= -1;
      } else if (shard.radius > 0.92) {
        shard.radius = 0.92;
        shard.radiusDriftSpeed *= -1;
      }

      shard.rot += shard.rotSpeed * p.driftSpeed * dt;
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      shards: this.shards.map((shard) => ({ ...shard })),
      phase: this.phase,
      prevActive: this.prevActive,
      pulse: this.pulse,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.shards;
    if (Array.isArray(raw)) {
      this.shards = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          angle: typeof o.angle === 'number' ? o.angle : 0,
          radius: typeof o.radius === 'number' ? clamp(o.radius, 0.05, 1) : 0.5,
          rot: typeof o.rot === 'number' ? o.rot : 0,
          rotSpeed: typeof o.rotSpeed === 'number' ? o.rotSpeed : 0,
          angleDriftSpeed: typeof o.angleDriftSpeed === 'number' ? o.angleDriftSpeed : 0,
          radiusDriftSpeed: typeof o.radiusDriftSpeed === 'number' ? o.radiusDriftSpeed : 0,
          size: typeof o.size === 'number' ? clamp(o.size, 0.1, 5) : 1,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          sides: o.sides === 4 ? 4 : 3,
        }];
      });
    }
    if (typeof state.phase === 'number') this.phase = state.phase;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.pulse === 'number') this.pulse = clamp01(state.pulse);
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
    const maxR = minDim * 0.46;
    const wedgeAngle = TWO_PI / p.folds;
    const pulseAmt = clamp01(this.pulse);
    const fallback = '#ffffff';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';

    for (let fi = 0; fi < p.folds; fi++) {
      ctx.save();
      ctx.rotate(fi * wedgeAngle + this.phase);
      if (fi % 2 === 1) ctx.scale(1, -1);

      for (const shard of this.shards) {
        const r = shard.radius * maxR * (1 + pulseAmt * 0.06);
        const x = Math.cos(shard.angle) * r;
        const y = Math.sin(shard.angle) * r;
        const size = shard.size * minDim * 0.028 * p.shardSize * (1 + pulseAmt * p.reactivity * 0.5);
        const color = getPaletteColor(palette, shard.colorSeed, fallback);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(shard.rot);
        ctx.beginPath();
        if (shard.sides === 3) {
          ctx.moveTo(0, -size);
          ctx.lineTo(size * 0.87, size * 0.5);
          ctx.lineTo(-size * 0.87, size * 0.5);
        } else {
          ctx.moveTo(0, -size);
          ctx.lineTo(size, 0);
          ctx.lineTo(0, size);
          ctx.lineTo(-size, 0);
        }
        ctx.closePath();
        ctx.fillStyle = toRgba(color, 0.35 + pulseAmt * 0.25);
        ctx.fill();
        ctx.strokeStyle = toRgba(color, 0.6 + pulseAmt * 0.3);
        ctx.lineWidth = Math.max(0.5, size * 0.08);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }
}

export const kaleidoscopeEffectDefinition = {
  ctor: KaleidoscopeEffect,
  icon: '◆',
  label: { en: 'Kaleidoscope', ru: 'Калейдоскоп' },
  category: 'geometry',
  audioBias: { bassBoost: 1.0, trebleBoost: 1.1, speed: 0.9 },
  stateful: true,
  params: {
    folds: {
      type: 'number',
      label: { en: 'Symmetry folds', ru: 'Осей симметрии' },
      default: 8,
      min: 4,
      max: 16,
      step: 1,
    },
    shardCount: {
      type: 'number',
      label: { en: 'Shards', ru: 'Осколков' },
      default: 12,
      min: 3,
      max: 30,
      step: 1,
    },
    shardSize: {
      type: 'number',
      label: { en: 'Shard size', ru: 'Размер осколков' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
    driftSpeed: {
      type: 'number',
      label: { en: 'Drift speed', ru: 'Скорость дрейфа' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.05,
    },
    reactivity: {
      type: 'number',
      label: { en: 'Beat reactivity', ru: 'Реакция на удар' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 0.4,
      min: 0,
      max: 2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
