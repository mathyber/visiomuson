import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Sparks (shape=0) shoot out fast, decelerate hard and glow, like a firework burst.
// Confetti (shape=1) is lighter, tumbles, and drifts down slowly like paper flecks.
type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageSec: number;
  lifeSec: number;
  size: number;
  colorSeed: number;
  shape: 0 | 1;
  rotation: number;
  rotSpeed: number;
  swayPhase: number;
  swaySpeed: number;
};

const TWO_PI = Math.PI * 2;
const MAX_PARTICLES = 900;
const BASE_SPEED = 620; // px/sec at 1080p reference, before burstStrength & per-particle jitter
const GRAVITY_BASE = 480; // px/sec^2 at 1080p reference
const SPARK_DRAG_PER_SEC = 0.32; // fraction of velocity kept after 1 full second
const CONFETTI_DRAG_PER_SEC = 0.55;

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

export class FireworksEffect extends BaseEffect {
  readonly name = 'Fireworks';

  private particles: Particle[] = [];
  private prevActive = false;
  private burstColorIndex = 0; // used when !multicolorBursts — cycles one color per burst

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      burstCount: clamp(Math.round(numParam(params, 'burstCount', 60)), 10, 200),
      confettiRatio: clamp01(numParam(params, 'confettiRatio', 0.35)),
      spreadDeg: clamp(numParam(params, 'spreadDeg', 360), 30, 360),
      burstStrength: clamp(numParam(params, 'burstStrength', 1), 0.3, 3),
      gravity: clamp(numParam(params, 'gravity', 1), 0, 3),
      particleLife: clamp(numParam(params, 'particleLife', 1.2), 0.4, 3),
      glow: clamp(numParam(params, 'glow', 1), 0, 3),
      multicolorBursts: typeof params.multicolorBursts === 'boolean' ? params.multicolorBursts : false,
    };
  }

  private spawnBurst(p: ReturnType<FireworksEffect['resolveParams']>, width: number, height: number, strength: number): void {
    const rng = this.rng.bind(this);
    const scale = Math.min(width, height) / 1080;
    const originX = width * (0.2 + rng() * 0.6);
    const originY = height * (0.15 + rng() * 0.35);
    const spreadRad = (p.spreadDeg * Math.PI) / 180;
    const speedScale = p.burstStrength * (0.7 + strength * 0.6);
    const soloColorSeed = this.burstColorIndex;

    for (let i = 0; i < p.burstCount; i++) {
      const isConfetti = rng() < p.confettiRatio;
      const angle = -Math.PI / 2 + (rng() - 0.5) * spreadRad;
      const speed = BASE_SPEED * scale * speedScale * (0.4 + rng() * 0.6) * (isConfetti ? 0.55 : 1);

      this.particles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        ageSec: 0,
        lifeSec: p.particleLife * (0.7 + rng() * 0.6) * (isConfetti ? 1.4 : 1),
        size: isConfetti ? 3 + rng() * 4 : 1 + rng() * 2.2,
        colorSeed: p.multicolorBursts ? Math.floor(rng() * 1000) : soloColorSeed,
        shape: isConfetti ? 1 : 0,
        rotation: rng() * TWO_PI,
        rotSpeed: (rng() - 0.5) * 8,
        swayPhase: rng() * TWO_PI,
        swaySpeed: 1.5 + rng() * 2,
      });
    }

    if (!p.multicolorBursts) this.burstColorIndex += 1;

    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  private step(dt: number, data: AudioData, width: number, height: number, p: ReturnType<FireworksEffect['resolveParams']>): void {
    const { active, level } = resolveCrossings(data, p.sources);
    if (active && !this.prevActive) this.spawnBurst(p, width, height, clamp01(level));
    this.prevActive = active;

    const scale = Math.min(width, height) / 1080;
    const gravityAccel = GRAVITY_BASE * p.gravity * scale;
    const sparkDrag = Math.pow(SPARK_DRAG_PER_SEC, dt);
    const confettiDrag = Math.pow(CONFETTI_DRAG_PER_SEC, dt);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.ageSec += dt;
      if (particle.ageSec >= particle.lifeSec || particle.y > height + 80) {
        this.particles.splice(i, 1);
        continue;
      }

      const isConfetti = particle.shape === 1;
      particle.vy += gravityAccel * (isConfetti ? 0.35 : 1) * dt;
      const drag = isConfetti ? confettiDrag : sparkDrag;
      particle.vx *= drag;
      particle.vy *= drag;

      particle.swayPhase += particle.swaySpeed * dt;
      const swayPx = isConfetti ? Math.sin(particle.swayPhase) * 26 * scale * dt : 0;

      particle.x += particle.vx * dt + swayPx;
      particle.y += particle.vy * dt;
      particle.rotation += particle.rotSpeed * dt;
    }
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, width, height, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      particles: this.particles.map((particle) => ({ ...particle })),
      prevActive: this.prevActive,
      burstColorIndex: this.burstColorIndex,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.particles;
    if (Array.isArray(raw)) {
      this.particles = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const lifeSec = typeof o.lifeSec === 'number' ? clamp(o.lifeSec, 0.05, 6) : 1;
        const ageSec = typeof o.ageSec === 'number' ? o.ageSec : 0;
        if (ageSec >= lifeSec) return [];
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          vx: typeof o.vx === 'number' ? o.vx : 0,
          vy: typeof o.vy === 'number' ? o.vy : 0,
          ageSec,
          lifeSec,
          size: typeof o.size === 'number' ? clamp(o.size, 0.5, 20) : 2,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          shape: o.shape === 1 ? 1 : 0,
          rotation: typeof o.rotation === 'number' ? o.rotation : 0,
          rotSpeed: typeof o.rotSpeed === 'number' ? o.rotSpeed : 0,
          swayPhase: typeof o.swayPhase === 'number' ? o.swayPhase : 0,
          swaySpeed: typeof o.swaySpeed === 'number' ? clamp(o.swaySpeed, 0.2, 8) : 2,
        }];
      });
    }
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.burstColorIndex === 'number') this.burstColorIndex = state.burstColorIndex;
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

    if (this.particles.length === 0) return;

    const scale = Math.min(width, height) / 1080;
    const fallback = '#ffd166';

    ctx.save();

    for (const particle of this.particles) {
      const t = clamp01(particle.ageSec / particle.lifeSec);
      const fade = 1 - t * t;
      if (fade < 0.02) continue;
      const color = getPaletteColor(palette, particle.colorSeed, fallback);

      if (particle.shape === 0) {
        ctx.globalCompositeOperation = 'lighter';
        const size = particle.size * scale * (0.6 + fade * 0.4);
        const speed = Math.hypot(particle.vx, particle.vy);
        const trailLen = Math.min(28, speed * 0.02) * scale;
        const dirX = speed > 1 ? particle.vx / speed : 0;
        const dirY = speed > 1 ? particle.vy / speed : -1;
        const tailX = particle.x - dirX * trailLen;
        const tailY = particle.y - dirY * trailLen;

        // Glow via a wide, faint second stroke instead of ctx.shadowBlur — shadowBlur
        // forces a per-shape blur pass and tanks performance with many concurrent sparks.
        if (p.glow > 0) {
          ctx.strokeStyle = toRgba(color, clamp(fade * 0.22 * p.glow, 0, 0.6));
          ctx.lineWidth = Math.max(1, size * (1.6 + p.glow * 1.4));
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(particle.x, particle.y);
          ctx.stroke();
        }

        ctx.strokeStyle = toRgba(color, fade * 0.85);
        ctx.lineWidth = Math.max(0.6, size);
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(particle.x, particle.y);
        ctx.stroke();
      } else {
        ctx.globalCompositeOperation = 'source-over';
        const w = particle.size * scale;
        const h = w * 1.6;
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.fillStyle = toRgba(color, fade * 0.9);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.restore();
      }
    }

    ctx.restore();
  }
}

export const fireworksEffectDefinition = {
  ctor: FireworksEffect,
  icon: '🎆',
  label: { en: 'Fireworks', ru: 'Фейерверк' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 1.3, trebleBoost: 0.7, speed: 1.0 },
  stateful: true,
  params: {
    burstCount: {
      type: 'number',
      label: { en: 'Particles per burst', ru: 'Частиц на залп' },
      default: 60,
      min: 10,
      max: 200,
      step: 5,
    },
    confettiRatio: {
      type: 'number',
      label: { en: 'Confetti mix', ru: 'Доля конфетти' },
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.05,
    },
    spreadDeg: {
      type: 'number',
      label: { en: 'Spread angle', ru: 'Угол разлёта' },
      default: 360,
      min: 30,
      max: 360,
      step: 5,
    },
    burstStrength: {
      type: 'number',
      label: { en: 'Burst strength', ru: 'Сила залпа' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
    gravity: {
      type: 'number',
      label: { en: 'Gravity', ru: 'Гравитация' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.05,
    },
    particleLife: {
      type: 'number',
      label: { en: 'Particle lifetime (s)', ru: 'Время жизни частиц (с)' },
      default: 1.2,
      min: 0.4,
      max: 3,
      step: 0.05,
    },
    glow: {
      type: 'number',
      label: { en: 'Spark glow', ru: 'Свечение искр' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.05,
    },
    multicolorBursts: {
      type: 'boolean',
      label: { en: 'Multicolor bursts', ru: 'Разноцветные залпы' },
      default: false,
    },
  },
} satisfies EffectDefinition;
