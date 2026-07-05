import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Mirror image of RainEffect/SnowEffect: buoyancy instead of gravity, bubbles rise from
// the bottom and either pop partway up (most of them) or drift fully off the top.
type Bubble = {
  x: number;
  y: number;
  r: number;
  riseSpeed: number; // px/sec at 1080p reference
  swayPhase: number;
  swaySpeed: number;
  wobblePhase: number;
  colorSeed: number;
  sizeT: number;  // 0..1 random size variance, independent of riseSpeed
  alphaT: number; // 0..1 random opacity variance, independent of riseSpeed
  popAtFrac: number; // pops when y <= popAtFrac*height; negative = "let it reach the top"
};

type Pop = {
  x: number;
  y: number;
  r: number;
  phase: number; // 0..1
  colorSeed: number;
};

const TWO_PI = Math.PI * 2;
const RISE_SPEED_MIN = 90;
const RISE_SPEED_MAX = 260;
const POP_DURATION_S = 0.35;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function clamp01(n: number): number {
  return clamp(n, 0, 1);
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

function spawnBubble(width: number, height: number, rng: () => number, maxSize: number, initial: boolean): Bubble {
  const r = 3 + rng() * Math.max(3, maxSize - 3);
  return {
    x: rng() * width,
    y: initial ? rng() * (height + 40) - 20 : height + r + rng() * 40,
    r,
    riseSpeed: RISE_SPEED_MIN + rng() * (RISE_SPEED_MAX - RISE_SPEED_MIN),
    swayPhase: rng() * TWO_PI,
    swaySpeed: 0.6 + rng() * 1.4,
    wobblePhase: rng() * TWO_PI,
    colorSeed: Math.floor(rng() * 1000),
    sizeT: rng(),
    alphaT: rng(),
    popAtFrac: rng() < 0.55 ? 0.05 + rng() * 0.75 : -0.04,
  };
}

function spawnPop(x: number, y: number, r: number, colorSeed: number): Pop {
  return { x, y, r, phase: 0, colorSeed };
}

export class BubblesEffect extends BaseEffect {
  readonly name = 'Bubbles';

  private bubbles: Bubble[] = [];
  private pops: Pop[] = [];
  private lastW = 0;
  private lastH = 0;
  private prevActive = false;

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      bubbleCount: clamp(Math.round(numParam(params, 'bubbleCount', 70)), 20, 200),
      riseSpeed: clamp(numParam(params, 'riseSpeed', 1), 0.3, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.6), 0, 2),
      maxSize: clamp(numParam(params, 'maxSize', 28), 8, 60),
      swayAmount: clamp(numParam(params, 'swayAmount', 1), 0, 2.5),
      popOnHits: typeof params.popOnHits === 'boolean' ? params.popOnHits : true,
      glow: clamp(numParam(params, 'glow', 0.6), 0, 2),
    };
  }

  private ensureBubbleCount(width: number, height: number, target: number, maxSize: number): void {
    const rng = this.rng.bind(this);
    if (this.lastW !== width || this.lastH !== height) {
      if (this.lastW > 0 && this.lastH > 0 && this.bubbles.length > 0) {
        const sx = width / this.lastW;
        const sy = height / this.lastH;
        for (const b of this.bubbles) {
          b.x *= sx;
          b.y *= sy;
        }
      }
      this.lastW = width;
      this.lastH = height;
    }

    while (this.bubbles.length < target) this.bubbles.push(spawnBubble(width, height, rng, maxSize, true));
    while (this.bubbles.length > target) this.bubbles.pop();
  }

  private step(dt: number, data: AudioData, width: number, height: number, p: ReturnType<BubblesEffect['resolveParams']>): void {
    this.ensureBubbleCount(width, height, p.bubbleCount, p.maxSize);
    const rng = this.rng.bind(this);

    const { active, level } = resolveCrossings(data, p.sources);
    if (p.popOnHits && active && !this.prevActive) {
      const burst = Math.max(2, Math.round(p.bubbleCount * 0.12 * (0.6 + clamp01(level) * 0.6)));
      for (let i = 0; i < burst; i++) this.bubbles.push(spawnBubble(width, height, rng, p.maxSize, false));
      while (this.bubbles.length > p.bubbleCount * 1.6) this.bubbles.shift();
    }
    this.prevActive = active;

    const heightScale = height / 1080;
    const energy = clamp01(data.energySmoothed ?? 0);
    const audioMul = clamp(1 + energy * p.audioSpeedBoost, 0.4, 3);

    for (const b of this.bubbles) {
      b.swayPhase += b.swaySpeed * dt;
      b.wobblePhase += dt * 2.2;
      const swayPx = Math.sin(b.swayPhase) * b.r * 0.9 * p.swayAmount;
      b.x += swayPx * dt * 1.6;
      b.y -= b.riseSpeed * heightScale * dt * p.riseSpeed * audioMul;

      const poppedMidway = b.popAtFrac >= 0 && b.y <= b.popAtFrac * height;
      const reachedTop = b.y <= -b.r * 2;
      if (poppedMidway || reachedTop) {
        this.pops.push(spawnPop(b.x, Math.max(-b.r, b.y), b.r, b.colorSeed));
        Object.assign(b, spawnBubble(width, height, rng, p.maxSize, false));
      }
      if (b.x < -b.r * 3) b.x = width + b.r * 2;
      else if (b.x > width + b.r * 3) b.x = -b.r * 2;
    }

    this.pops = this.pops
      .map((pop) => ({ ...pop, phase: pop.phase + dt / POP_DURATION_S }))
      .filter((pop) => pop.phase < 1);
  }

  override tick(data: AudioData, width: number, height: number, _palette: string[], params?: EffectParams): void {
    this.step(clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2), data, width, height, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      bubbles: this.bubbles.map((b) => ({ ...b })),
      pops: this.pops.map((p) => ({ ...p })),
      lastW: this.lastW,
      lastH: this.lastH,
      prevActive: this.prevActive,
    };
  }

  override setState(state: EffectState): void {
    const rawBubbles = state.bubbles;
    if (Array.isArray(rawBubbles)) {
      this.bubbles = rawBubbles.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          r: typeof o.r === 'number' ? clamp(o.r, 1, 200) : 10,
          riseSpeed: typeof o.riseSpeed === 'number' ? clamp(o.riseSpeed, 20, 800) : RISE_SPEED_MIN,
          swayPhase: typeof o.swayPhase === 'number' ? o.swayPhase : 0,
          swaySpeed: typeof o.swaySpeed === 'number' ? clamp(o.swaySpeed, 0.1, 4) : 1,
          wobblePhase: typeof o.wobblePhase === 'number' ? o.wobblePhase : 0,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          sizeT: typeof o.sizeT === 'number' ? clamp01(o.sizeT) : 0.5,
          alphaT: typeof o.alphaT === 'number' ? clamp01(o.alphaT) : 0.5,
          popAtFrac: typeof o.popAtFrac === 'number' ? clamp(o.popAtFrac, -1, 1) : -0.04,
        }];
      });
    }
    const rawPops = state.pops;
    if (Array.isArray(rawPops)) {
      this.pops = rawPops.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const phase = typeof o.phase === 'number' ? clamp01(o.phase) : 0;
        if (phase >= 1) return [];
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          r: typeof o.r === 'number' ? clamp(o.r, 1, 200) : 10,
          phase,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
        }];
      });
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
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

    const heightScale = height / 1080;
    const fallback = '#bfe8ff';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const b of this.bubbles) {
      const color = getPaletteColor(palette, b.colorSeed, fallback);
      const displayR = b.r * (0.85 + b.sizeT * 0.35) * (1 + Math.sin(b.wobblePhase) * 0.06) * heightScale;
      if (displayR < 0.5) continue;
      const alpha = clamp(0.12 + b.alphaT * 0.32, 0.06, 0.55);

      const grad = ctx.createRadialGradient(
        b.x - displayR * 0.3, b.y - displayR * 0.3, 0,
        b.x, b.y, displayR,
      );
      grad.addColorStop(0, toRgba('#ffffff', alpha * 0.5));
      grad.addColorStop(0.7, toRgba(color, alpha * 0.4));
      grad.addColorStop(1, toRgba(color, alpha * 0.15));
      ctx.beginPath();
      ctx.arc(b.x, b.y, displayR, 0, TWO_PI);
      ctx.fillStyle = grad;
      ctx.fill();

      // Glow via alpha/width only — no ctx.shadowBlur (see FireworksEffect's perf note:
      // per-particle shadowBlur is one of the most expensive Canvas2D operations).
      ctx.strokeStyle = toRgba(color, clamp(alpha * 1.6 * (0.5 + p.glow * 0.5), 0, 0.85));
      ctx.lineWidth = Math.max(0.5, displayR * 0.05);
      ctx.beginPath();
      ctx.arc(b.x, b.y, displayR, 0, TWO_PI);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(
        b.x - displayR * 0.35, b.y - displayR * 0.4,
        displayR * 0.28, displayR * 0.16,
        -0.6, 0, TWO_PI,
      );
      ctx.fillStyle = toRgba('#ffffff', alpha * 1.4);
      ctx.fill();
    }

    for (const pop of this.pops) {
      const color = getPaletteColor(palette, pop.colorSeed, fallback);
      const ease = 1 - (1 - pop.phase) * (1 - pop.phase);
      const ringR = Math.max(1, pop.r * heightScale * (0.6 + ease * 1.1));
      const alpha = (1 - pop.phase) * 0.5;
      ctx.beginPath();
      ctx.arc(pop.x, pop.y, ringR, 0, TWO_PI);
      ctx.strokeStyle = toRgba(color, alpha);
      ctx.lineWidth = Math.max(0.5, ringR * 0.12);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const bubblesEffectDefinition = {
  ctor: BubblesEffect,
  icon: '🫧',
  label: { en: 'Bubbles', ru: 'Пузыри' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 0.9, speed: 1.0 },
  stateful: true,
  params: {
    bubbleCount: {
      type: 'number',
      label: { en: 'Bubbles', ru: 'Пузырей' },
      default: 70,
      min: 20,
      max: 200,
      step: 5,
    },
    riseSpeed: {
      type: 'number',
      label: { en: 'Rise speed', ru: 'Скорость всплытия' },
      default: 1,
      min: 0.3,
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
    maxSize: {
      type: 'number',
      label: { en: 'Max bubble size', ru: 'Макс. размер пузыря' },
      default: 28,
      min: 8,
      max: 60,
      step: 1,
    },
    swayAmount: {
      type: 'number',
      label: { en: 'Sway', ru: 'Покачивание' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    popOnHits: {
      type: 'boolean',
      label: { en: 'Extra burst on hits', ru: 'Всплеск на ударах' },
      default: true,
    },
    glow: {
      type: 'number',
      label: { en: 'Rim glow', ru: 'Свечение краёв' },
      default: 0.6,
      min: 0,
      max: 2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
