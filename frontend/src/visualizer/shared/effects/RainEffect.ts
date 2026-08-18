import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

type Drop = {
  x: number;
  y: number;
  vy: number; // px/sec at 1080p reference height
  hueT: number;
  sizeT: number;  // 0..1 random size variance, independent of speed
  alphaT: number; // 0..1 random opacity variance, independent of speed
};

type Splash = {
  x: number;
  phase: number; // 0..1
  strength: number;
  hueT: number;
  flicks: number[]; // per-droplet horizontal angle offsets (radians from straight up)
};

const SPLASH_DURATION_S = 0.4;
const VY_MIN = 780;
const VY_MAX = 1500;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function clamp01(n: number): number {
  return clamp(n, 0, 1);
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

function spawnDrop(width: number, height: number, rng: () => number): Drop {
  return {
    x: rng() * width,
    // Spread across the full visible height on initial spawn (like Snow) so a
    // single static preview frame already shows drops, not an empty canvas.
    // Respawns after hitting the ground override `y` back above the frame.
    y: rng() * (height + 40) - 20,
    vy: VY_MIN + rng() * (VY_MAX - VY_MIN),
    hueT: rng(),
    sizeT: rng(),
    alphaT: rng(),
  };
}

function spawnSplash(x: number, strength: number, hueT: number, rng: () => number): Splash {
  return {
    x,
    phase: 0,
    strength,
    hueT,
    flicks: [-0.55 + rng() * 0.2, 0 + (rng() - 0.5) * 0.15, 0.55 - rng() * 0.2],
  };
}

export class RainEffect extends BaseEffect {
  readonly name = 'Rain';

  private drops: Drop[] = [];
  private splashes: Splash[] = [];
  private lastW = 0;
  private lastH = 0;
  private windTilt = 0; // smoothed -1..1 slant driven by audio
  private glowPulse = 0;
  private stateAdvancedInTick = false;

  private rng(): number {
    return Math.random();
  }

  private ensureDropCount(width: number, height: number, target: number): void {
    if (this.lastW !== width || this.lastH !== height) {
      if (this.lastW > 0 && this.lastH > 0 && this.drops.length > 0) {
        const sx = width / this.lastW;
        const sy = height / this.lastH;
        for (const d of this.drops) {
          d.x *= sx;
          d.y *= sy;
        }
      }
      this.lastW = width;
      this.lastH = height;
    }

    const n = clamp(Math.round(target), 40, 320);
    const rng = this.rng.bind(this);
    while (this.drops.length < n) this.drops.push(spawnDrop(width, height, rng));
    while (this.drops.length > n) this.drops.pop();
  }

  private advanceState(data: AudioData, width: number, height: number, params: EffectParams = {}): void {
    const dropCount = typeof params.dropCount === 'number' ? params.dropCount : 140;
    const fallSpeed = typeof params.fallSpeed === 'number' ? params.fallSpeed : 1;
    const windAmount = typeof params.windAmount === 'number' ? params.windAmount : 0.6;
    const splashesEnabled = typeof params.splashes === 'boolean' ? params.splashes : true;

    this.ensureDropCount(width, height, dropCount);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );

    const dt = clamp(typeof data.deltaTime === 'number' ? data.deltaTime : 1 / 60, 0.0005, 0.12);
    const scale = Math.min(width, height) / 1080;
    const rng = this.rng.bind(this);

    const windTarget = clamp(
      (((data.energySmoothed ?? 0) - 0.4) + ((data.treble ?? 0) - 0.35) * 0.7) * windAmount,
      -1,
      1,
    );
    this.windTilt += (windTarget - this.windTilt) * clamp(dt * 2.2, 0, 1);
    if (crossingActive) this.windTilt = clamp(this.windTilt + crossingLevel * windAmount * 0.4, -1.4, 1.4);

    if (crossingActive) {
      this.glowPulse = Math.min(1, this.glowPulse + 0.5 + clamp01(crossingLevel) * 0.45);
    }
    this.glowPulse *= Math.pow(0.02, dt);

    for (const d of this.drops) {
      const vx = this.windTilt * d.vy * 0.45;
      d.x += vx * scale * dt * fallSpeed;
      d.y += d.vy * scale * dt * fallSpeed;

      if (d.y > height) {
        if (splashesEnabled) {
          const strength = clamp01((d.vy - VY_MIN) / (VY_MAX - VY_MIN)) * 0.6 + 0.4;
          this.splashes.push(spawnSplash(d.x, strength, d.hueT, rng));
        }
        Object.assign(d, spawnDrop(width, height, rng));
        d.y = -rng() * height * 0.3 - 10;
      }
      if (d.x < -20) d.x = width + 20;
      else if (d.x > width + 20) d.x = -20;
    }

    this.splashes = this.splashes
      .map((s) => ({ ...s, phase: s.phase + dt / SPLASH_DURATION_S }))
      .filter((s) => s.phase < 1);
  }

  tick(data: AudioData, width: number, height: number, _palette: string[], params?: EffectParams): void {
    this.advanceState(data, width, height, params);
    this.stateAdvancedInTick = true;
  }

  getState(): EffectState {
    return {
      drops: this.drops.map((d) => ({ ...d })),
      splashes: this.splashes.map((s) => ({ ...s, flicks: [...s.flicks] })),
      lastW: this.lastW,
      lastH: this.lastH,
      windTilt: this.windTilt,
      glowPulse: this.glowPulse,
    };
  }

  setState(state: EffectState): void {
    const rawDrops = state.drops;
    if (Array.isArray(rawDrops)) {
      this.drops = rawDrops.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          vy: typeof o.vy === 'number' ? clamp(o.vy, 100, 3000) : VY_MIN,
          hueT: typeof o.hueT === 'number' ? clamp01(o.hueT) : 0.5,
          sizeT: typeof o.sizeT === 'number' ? clamp01(o.sizeT) : 0.5,
          alphaT: typeof o.alphaT === 'number' ? clamp01(o.alphaT) : 0.5,
        }];
      });
    }
    const rawSplashes = state.splashes;
    if (Array.isArray(rawSplashes)) {
      this.splashes = rawSplashes.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const flicksRaw = o.flicks;
        const flicks = Array.isArray(flicksRaw) ? flicksRaw.filter((n): n is number => typeof n === 'number') : [-0.5, 0, 0.5];
        const phase = typeof o.phase === 'number' ? clamp01(o.phase) : 0;
        if (phase >= 1) return [];
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          phase,
          strength: typeof o.strength === 'number' ? clamp01(o.strength) : 0.6,
          hueT: typeof o.hueT === 'number' ? clamp01(o.hueT) : 0.5,
          flicks: flicks.length > 0 ? flicks : [-0.5, 0, 0.5],
        }];
      });
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (typeof state.windTilt === 'number') this.windTilt = clamp(state.windTilt, -1.4, 1.4);
    if (typeof state.glowPulse === 'number') this.glowPulse = clamp(state.glowPulse, 0, 1.5);
    this.stateAdvancedInTick = false;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    if (!this.stateAdvancedInTick) {
      this.advanceState(data, width, height, params);
    }
    this.stateAdvancedInTick = false;

    const dropLength = typeof params.dropLength === 'number' ? params.dropLength : 22;
    const glowOnHits = typeof params.glowOnHits === 'boolean' ? params.glowOnHits : true;
    const scale = Math.min(width, height) / 1080;
    const glowAmt = glowOnHits ? clamp01(this.glowPulse) : 0;
    const fallbackColor = '#bcdcff';

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';

    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i]!;
      const speedNorm = clamp01((d.vy - VY_MIN) / (VY_MAX - VY_MIN));
      const color = getPaletteColor(palette, Math.floor(d.hueT * palette.length), fallbackColor);
      const len = dropLength * (0.45 + speedNorm * 0.55 + d.sizeT * 0.5) * scale;
      const vx = this.windTilt * d.vy * 0.45;
      const mag = Math.hypot(vx, d.vy) || 1;
      const dirX = vx / mag;
      const dirY = d.vy / mag;

      ctx.beginPath();
      ctx.moveTo(d.x - dirX * len, d.y - dirY * len);
      ctx.lineTo(d.x, d.y);
      ctx.strokeStyle = toRgba(color, clamp(0.16 + speedNorm * 0.22 + d.alphaT * 0.5, 0.12, 0.95));
      ctx.lineWidth = 1 + speedNorm * 1 + d.sizeT * 0.8;
      if (glowAmt > 0.05) {
        ctx.shadowBlur = 6 * glowAmt;
        ctx.shadowColor = toRgba(color, 0.6 * glowAmt);
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
    }

    ctx.shadowBlur = 0;

    for (const s of this.splashes) {
      const color = getPaletteColor(palette, Math.floor(s.hueT * palette.length), fallbackColor);
      const ease = 1 - Math.pow(1 - s.phase, 2);
      const ringRx = (6 + s.strength * 22) * scale * ease;
      const ringRy = ringRx * 0.3;
      const ringAlpha = s.strength * (1 - s.phase) * 0.7;

      ctx.beginPath();
      ctx.ellipse(s.x, height, ringRx, ringRy, 0, Math.PI, Math.PI * 2);
      ctx.strokeStyle = toRgba(color, ringAlpha);
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();

      const flickRise = 18 * s.strength * scale;
      for (const angle of s.flicks) {
        const t = s.phase;
        const upY = -flickRise * 4 * t * (1 - t);
        const spreadX = Math.sin(angle) * flickRise * 1.6 * t;
        ctx.beginPath();
        ctx.arc(s.x + spreadX, height + upY, 1.1 * scale, 0, Math.PI * 2);
        ctx.fillStyle = toRgba(color, (1 - t) * s.strength * 0.8);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const rainEffectDefinition = {
  ctor: RainEffect,
  icon: '🌧',
  label: { en: 'Rain', ru: 'Дождь' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 0.9, trebleBoost: 1.2, speed: 1.05 },
  stateful: true,
  defaultPalette: 'ocean',
  params: {
    dropCount: {
      type: 'number',
      label: { en: 'Drops', ru: 'Капель' },
      default: 140,
      min: 40,
      max: 320,
      step: 4,
    },
    fallSpeed: {
      type: 'number',
      label: { en: 'Fall speed', ru: 'Скорость падения' },
      default: 1,
      min: 0.4,
      max: 2.5,
      step: 0.05,
    },
    windAmount: {
      type: 'number',
      label: { en: 'Wind (audio)', ru: 'Ветер (аудио)' },
      default: 0.6,
      min: 0,
      max: 1.5,
      step: 0.05,
    },
    dropLength: {
      type: 'number',
      label: { en: 'Drop length', ru: 'Длина капли' },
      default: 22,
      min: 6,
      max: 60,
      step: 1,
    },
    splashes: {
      type: 'boolean',
      label: { en: 'Splashes on ground', ru: 'Всплески у земли' },
      default: true,
    },
    glowOnHits: {
      type: 'boolean',
      label: { en: 'Glow on hits', ru: 'Свечение на ударах' },
      default: true,
    },
  },
} satisfies EffectDefinition;
