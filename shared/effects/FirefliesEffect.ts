import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Classic boids (separation/alignment/cohesion) plus a slow wander force and soft edge
// containment — none of the other particle effects steer off neighbours, they're all
// pure ballistic/gravity physics. Rendered as bioluminescent fireflies: a faint always-on
// body dot plus a bright pulsing glow that flashes and fades on its own per-firefly cycle.
type Boid = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  wanderAngle: number;
  flashPhase: number; // 0..1, loops
  flashSpeed: number; // cycles/sec
  colorSeed: number;
};

const TWO_PI = Math.PI * 2;
const MAX_SPEED_BASE = 130; // px/sec at 1080p reference, maxSpeed=1, no audio boost
const MAX_FORCE_BASE = 90; // px/sec^2
const NEIGHBOR_RADIUS_FRAC = 0.14; // of minDim
const SEPARATION_RADIUS_FRAC = 0.035;
const SEP_WEIGHT = 1.6;
const ALIGN_WEIGHT = 1.0;
const COH_WEIGHT = 0.8;
const WANDER_WEIGHT = 0.6;
const CONTAIN_WEIGHT = 2.2;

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

/** Quick bright attack, slower decay, then dark for the rest of the cycle — a stylised
 * bioluminescent blink rather than a smooth sine pulse. */
function flashEnvelope(t: number): number {
  if (t < 0.08) return t / 0.08;
  if (t < 0.35) return 1 - ((t - 0.08) / 0.27) * 0.7;
  if (t < 0.5) return 0.3 * (1 - (t - 0.35) / 0.15);
  return 0;
}

function spawnBoid(width: number, height: number, rng: () => number): Boid {
  const angle = rng() * TWO_PI;
  const speed = rng() * MAX_SPEED_BASE * 0.5;
  return {
    x: rng() * width,
    y: rng() * height,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    wanderAngle: rng() * TWO_PI,
    flashPhase: rng(),
    flashSpeed: 0.35 + rng() * 0.75,
    colorSeed: Math.floor(rng() * 1000),
  };
}

export class FirefliesEffect extends BaseEffect {
  readonly name = 'Fireflies';

  private boids: Boid[] = [];
  private lastW = 0;
  private lastH = 0;
  private prevActive = false;
  private panic = 0; // decaying startle-scatter, 0..1

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      boidCount: clamp(Math.round(numParam(params, 'boidCount', 60)), 15, 150),
      maxSpeed: clamp(numParam(params, 'maxSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.6), 0, 2),
      cohesionStrength: clamp(numParam(params, 'cohesionStrength', 1), 0, 2.5),
      separationStrength: clamp(numParam(params, 'separationStrength', 1), 0, 2.5),
      alignStrength: clamp(numParam(params, 'alignStrength', 1), 0, 2.5),
      scatterOnHits: typeof params.scatterOnHits === 'boolean' ? params.scatterOnHits : true,
      glowSize: clamp(numParam(params, 'glowSize', 1), 0.3, 3),
    };
  }

  private ensureBoidCount(width: number, height: number, target: number): void {
    const rng = this.rng.bind(this);
    if (this.lastW !== width || this.lastH !== height) {
      if (this.lastW > 0 && this.lastH > 0 && this.boids.length > 0) {
        const sx = width / this.lastW;
        const sy = height / this.lastH;
        for (const b of this.boids) {
          b.x *= sx;
          b.y *= sy;
        }
      }
      this.lastW = width;
      this.lastH = height;
    }
    while (this.boids.length < target) this.boids.push(spawnBoid(width, height, rng));
    while (this.boids.length > target) this.boids.pop();
  }

  private step(dt: number, data: AudioData, width: number, height: number, p: ReturnType<FirefliesEffect['resolveParams']>): void {
    this.ensureBoidCount(width, height, p.boidCount);
    const minDim = Math.min(width, height);
    const heightScale = minDim / 1080;
    const rng = this.rng.bind(this);

    const { active } = resolveCrossings(data, p.sources);
    if (p.scatterOnHits && active && !this.prevActive) {
      this.panic = 1;
      const kick = MAX_SPEED_BASE * 1.8 * heightScale;
      for (const b of this.boids) {
        const ang = rng() * TWO_PI;
        b.vx += Math.cos(ang) * kick;
        b.vy += Math.sin(ang) * kick;
      }
    }
    this.prevActive = active;
    this.panic *= Math.exp(-1.2 * dt);

    const energy = clamp01(data.energySmoothed ?? 0);
    const speedMul = clamp(1 + energy * p.audioSpeedBoost, 0.3, 3);
    const maxSpeed = MAX_SPEED_BASE * p.maxSpeed * speedMul * heightScale * (1 + this.panic * 0.8);
    const maxForce = MAX_FORCE_BASE * heightScale;
    const neighborR = NEIGHBOR_RADIUS_FRAC * minDim;
    const sepR = SEPARATION_RADIUS_FRAC * minDim;
    const margin = minDim * 0.08;
    const sepStrength = p.separationStrength * (1 + this.panic * 1.4);

    for (let i = 0; i < this.boids.length; i++) {
      const b = this.boids[i];
      let sepX = 0, sepY = 0;
      let alignX = 0, alignY = 0;
      let cohX = 0, cohY = 0;
      let neighborCount = 0;

      for (let j = 0; j < this.boids.length; j++) {
        if (j === i) continue;
        const other = this.boids[j];
        const dx = b.x - other.x, dy = b.y - other.y;
        const dist = Math.hypot(dx, dy);
        if (dist > neighborR || dist < 0.001) continue;
        neighborCount++;
        alignX += other.vx;
        alignY += other.vy;
        cohX += other.x;
        cohY += other.y;
        if (dist < sepR) {
          sepX += dx / dist;
          sepY += dy / dist;
        }
      }

      let accelX = sepX * SEP_WEIGHT * sepStrength;
      let accelY = sepY * SEP_WEIGHT * sepStrength;

      if (neighborCount > 0) {
        accelX += (alignX / neighborCount - b.vx) * ALIGN_WEIGHT * p.alignStrength * 0.05;
        accelY += (alignY / neighborCount - b.vy) * ALIGN_WEIGHT * p.alignStrength * 0.05;
        accelX += (cohX / neighborCount - b.x) * COH_WEIGHT * p.cohesionStrength * 0.01;
        accelY += (cohY / neighborCount - b.y) * COH_WEIGHT * p.cohesionStrength * 0.01;
      }

      b.wanderAngle += (rng() - 0.5) * 2.4 * dt;
      accelX += Math.cos(b.wanderAngle) * WANDER_WEIGHT;
      accelY += Math.sin(b.wanderAngle) * WANDER_WEIGHT;

      if (b.x < margin) accelX += (margin - b.x) * CONTAIN_WEIGHT * 0.02;
      else if (b.x > width - margin) accelX += (width - margin - b.x) * CONTAIN_WEIGHT * 0.02;
      if (b.y < margin) accelY += (margin - b.y) * CONTAIN_WEIGHT * 0.02;
      else if (b.y > height - margin) accelY += (height - margin - b.y) * CONTAIN_WEIGHT * 0.02;

      const accelMag = Math.hypot(accelX, accelY);
      if (accelMag > maxForce) {
        accelX = (accelX / accelMag) * maxForce;
        accelY = (accelY / accelMag) * maxForce;
      }

      b.vx += accelX * dt;
      b.vy += accelY * dt;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > maxSpeed) {
        b.vx = (b.vx / speed) * maxSpeed;
        b.vy = (b.vy / speed) * maxSpeed;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.x = clamp(b.x, -margin, width + margin);
      b.y = clamp(b.y, -margin, height + margin);

      b.flashPhase = (b.flashPhase + dt * b.flashSpeed) % 1;
    }
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, width, height, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      boids: this.boids.map((b) => ({ ...b })),
      lastW: this.lastW,
      lastH: this.lastH,
      prevActive: this.prevActive,
      panic: this.panic,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.boids;
    if (Array.isArray(raw)) {
      this.boids = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          vx: typeof o.vx === 'number' ? o.vx : 0,
          vy: typeof o.vy === 'number' ? o.vy : 0,
          wanderAngle: typeof o.wanderAngle === 'number' ? o.wanderAngle : 0,
          flashPhase: typeof o.flashPhase === 'number' ? clamp01(o.flashPhase) : 0,
          flashSpeed: typeof o.flashSpeed === 'number' ? clamp(o.flashSpeed, 0.1, 3) : 0.5,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
        }];
      });
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.panic === 'number') this.panic = clamp01(state.panic);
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
    this.step(dt, data, width, height, p);

    const resScale = Math.min(width, height) / 1080;
    const fallback = '#c8ff8a';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const b of this.boids) {
      const color = getPaletteColor(palette, b.colorSeed, fallback);
      const brightness = flashEnvelope(b.flashPhase);

      const bodyR = Math.max(0.6, 1.6 * resScale);
      ctx.beginPath();
      ctx.arc(b.x, b.y, bodyR, 0, TWO_PI);
      ctx.fillStyle = toRgba(color, 0.35);
      ctx.fill();

      if (brightness > 0.02) {
        const glowR = Math.max(1, (2 + brightness * 11) * p.glowSize * resScale);
        const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, glowR);
        grad.addColorStop(0, toRgba('#ffffff', brightness * 0.9));
        grad.addColorStop(0.4, toRgba(color, brightness * 0.7));
        grad.addColorStop(1, toRgba(color, 0));
        ctx.beginPath();
        ctx.arc(b.x, b.y, glowR, 0, TWO_PI);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const firefliesEffectDefinition = {
  ctor: FirefliesEffect,
  icon: '✨',
  label: { en: 'Fireflies', ru: 'Светлячки' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 0.8, trebleBoost: 1.1, speed: 0.9 },
  stateful: true,
  params: {
    boidCount: {
      type: 'number',
      label: { en: 'Fireflies', ru: 'Светлячков' },
      default: 60,
      min: 15,
      max: 150,
      step: 5,
    },
    maxSpeed: {
      type: 'number',
      label: { en: 'Speed', ru: 'Скорость' },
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
    cohesionStrength: {
      type: 'number',
      label: { en: 'Cohesion', ru: 'Слитность' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    separationStrength: {
      type: 'number',
      label: { en: 'Separation', ru: 'Разлёт' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    alignStrength: {
      type: 'number',
      label: { en: 'Alignment', ru: 'Выравнивание' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    scatterOnHits: {
      type: 'boolean',
      label: { en: 'Scatter on hits', ru: 'Разлёт на ударах' },
      default: true,
    },
    glowSize: {
      type: 'number',
      label: { en: 'Glow size', ru: 'Размер свечения' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
