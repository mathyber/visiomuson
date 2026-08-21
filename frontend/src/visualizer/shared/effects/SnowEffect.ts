import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

type Flake = {
  x: number;
  y: number;
  vy: number;
  wobblePhase: number;
  wobbleSpeed: number;
  r: number;
  hueT: number;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function mixTowardWhite(hex: string, whiteMix: number): string {
  const [r, g, b] = parseHex(hex);
  const t = clamp(whiteMix, 0, 1);
  const rr = Math.round(r + (255 - r) * t);
  const gg = Math.round(g + (255 - g) * t);
  const bb = Math.round(b + (255 - b) * t);
  return `rgb(${rr},${gg},${bb})`;
}

function byteToHex2(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

/** Smooth colour along palette stops so `t` uses the whole gradient, not one swatch. */
function interpolatePaletteColor(palette: string[], t: number): string {
  const p = palette.length > 0 ? palette : ['#e8f4ff'];
  if (p.length === 1) return p[0] ?? '#ffffff';
  const u = ((t % 1) + 1) % 1;
  const scaled = u * (p.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const c1 = parseHex(p[Math.min(idx, p.length - 1)] ?? '#ffffff');
  const c2 = parseHex(p[Math.min(idx + 1, p.length - 1)] ?? '#ffffff');
  const rr = Math.round(c1[0] + (c2[0] - c1[0]) * frac);
  const gg = Math.round(c1[1] + (c2[1] - c1[1]) * frac);
  const bb = Math.round(c1[2] + (c2[2] - c1[2]) * frac);
  return `#${byteToHex2(rr)}${byteToHex2(gg)}${byteToHex2(bb)}`;
}

/** Light «frost» on top of palette hue — old code used ~0.72 white and killed all chroma. */
function snowFlakeFillFromPalette(baseHex: string, flakeRadius: number): string {
  const frost = clamp(0.1 + Math.min(flakeRadius / 30, 1) * 0.22, 0.06, 0.38);
  return mixTowardWhite(baseHex, frost);
}

/** Smallest radius in the random range (px). */
const FLAKE_R_MIN = 0.38;
/** Hard ceiling for flake radius (px) — matches param schema max. */
const FLAKE_R_ABS_MAX = 30;

function spawnFlake(
  width: number,
  height: number,
  rng: () => number,
  rMin: number,
  rMax: number,
): Flake {
  const lo = clamp(rMin, 0.1, FLAKE_R_ABS_MAX - 0.2);
  const hi = clamp(rMax, lo + 0.12, FLAKE_R_ABS_MAX);
  return {
    x: rng() * width,
    y: rng() * (height + 40) - 20,
    vy: 28 + rng() * 95,
    wobblePhase: rng() * Math.PI * 2,
    wobbleSpeed: 0.7 + rng() * 1.6,
    r: lo + rng() * (hi - lo),
    hueT: rng(),
  };
}

export class SnowEffect extends BaseEffect {
  readonly name = 'Snow';

  private flakes: Flake[] = [];
  private lastW = 0;
  private lastH = 0;
  private gust = 0;
  /** Decaying hit-driven glow 0–1; drives visible halo (not only canvas shadow). */
  private glowPulse = 0;
  private stateAdvancedInTick = false;

  private rng(): number {
    return Math.random();
  }

  private ensureFlakeCount(width: number, height: number, target: number, rMin: number, rMax: number): void {
    const rng = this.rng.bind(this);
    if (this.lastW !== width || this.lastH !== height) {
      if (this.lastW > 0 && this.lastH > 0 && this.flakes.length > 0) {
        const sx = width / this.lastW;
        const sy = height / this.lastH;
        // Radius is authored relative to minDim/1080 (see advanceState) — rescale existing
        // flakes by the same ratio the reference scale moved by, same as x/y above. Without this,
        // resizing only re-clamps `r` into the new [rMin, rMax] window (see advanceState's per-
        // frame clamp), which snaps big flakes to the new ceiling and leaves mid-size ones at
        // their old absolute px size instead of shrinking/growing them proportionally.
        const rScale = Math.min(width, height) / Math.min(this.lastW, this.lastH);
        for (const f of this.flakes) {
          f.x *= sx;
          f.y *= sy;
          f.r *= rScale;
        }
      }
      this.lastW = width;
      this.lastH = height;
    }

    const n = clamp(Math.round(target), 24, 360);
    while (this.flakes.length < n) {
      this.flakes.push(spawnFlake(width, height, rng, rMin, rMax));
    }
    while (this.flakes.length > n) {
      this.flakes.pop();
    }

    // Fill params-driven respawn if array was empty (first frame)
    if (this.flakes.length === 0) {
      for (let i = 0; i < n; i++) this.flakes.push(spawnFlake(width, height, rng, rMin, rMax));
    }
  }

  private advanceState(data: AudioData, width: number, height: number, params: EffectParams = {}): void {
    const flakeCount = typeof params.flakeCount === 'number' ? params.flakeCount : 160;
    const fallSpeed = typeof params.fallSpeed === 'number' ? params.fallSpeed : 1;
    const windAmount = typeof params.windAmount === 'number' ? params.windAmount : 0.75;
    const wobbleAmt = typeof params.wobble === 'number' ? params.wobble : 0.65;
    const rMin = FLAKE_R_MIN;
    const flakeMaxSize =
      typeof params.flakeMaxSize === 'number' && Number.isFinite(params.flakeMaxSize)
        ? clamp(params.flakeMaxSize, rMin + 0.15, FLAKE_R_ABS_MAX)
        : 1.9;
    // flakeMaxSize/rMin are authored as "px radius @1080p" — scale by resolution so flake size
    // reads the same relative to the frame at 360p and 4K instead of shrinking to dust at 4K.
    const resScale = Math.min(width, height) / 1080;
    const rMax = flakeMaxSize * resScale;
    const rMinScaled = rMin * resScale;

    this.ensureFlakeCount(width, height, flakeCount, rMinScaled, rMax);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);

    const dt = clamp(typeof data.deltaTime === 'number' ? data.deltaTime : 1 / 60, 0.0005, 0.12);
    const frameScale = dt * 60;
    const minDim = Math.min(width, height);

    if (crossingActive) {
      this.gust = Math.min(1.4, this.gust + 0.35 + crossingLevel * 0.4);
    }
    this.gust *= 0.92;

    if (crossingActive) {
      this.glowPulse = Math.min(
        1,
        this.glowPulse + 0.5 + clamp(crossingLevel, 0, 1) * 0.45,
      );
    }
    this.glowPulse *= 0.93;

    const windBase =
      ((data.energySmoothed ?? 0) - 0.42) * windAmount * minDim * 0.55 +
      ((data.treble ?? 0) - 0.35) * windAmount * minDim * 0.35 +
      this.gust * minDim * 0.12;

    const rng = this.rng.bind(this);

    for (const f of this.flakes) {
      f.r = clamp(f.r, rMinScaled, rMax);
      f.wobblePhase += f.wobbleSpeed * frameScale * 0.045;
      const sway = Math.sin(f.wobblePhase) * f.r * 4.2 * wobbleAmt;
      f.x += (windBase * frameScale * 0.018 + sway * frameScale * 0.11) * fallSpeed;
      f.y += f.vy * frameScale * 0.016 * fallSpeed * (height / 540);

      if (f.y > height + f.r * 6) {
        Object.assign(f, spawnFlake(width, height, rng, rMinScaled, rMax));
        f.y = -10 - rng() * 120;
      }
      if (f.x < -f.r * 8) f.x = width + f.r * 4;
      else if (f.x > width + f.r * 8) f.x = -f.r * 4;
    }
  }

  tick(data: AudioData, width: number, height: number, _palette: string[], params?: EffectParams): void {
    this.advanceState(data, width, height, params);
    this.stateAdvancedInTick = true;
  }

  getState(): EffectState {
    return {
      flakes: this.flakes.map((f) => ({ ...f })),
      lastW: this.lastW,
      lastH: this.lastH,
      gust: this.gust,
      glowPulse: this.glowPulse,
    };
  }

  setState(state: EffectState): void {
    const raw = state.flakes;
    if (Array.isArray(raw)) {
      this.flakes = raw.map((item) => {
        if (!item || typeof item !== 'object') {
          return spawnFlake(640, 360, () => Math.random(), FLAKE_R_MIN, 1.9);
        }
        const o = item as Record<string, unknown>;
        return {
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          vy: typeof o.vy === 'number' ? clamp(o.vy, 8, 220) : 60,
          wobblePhase: typeof o.wobblePhase === 'number' ? o.wobblePhase : 0,
          wobbleSpeed: typeof o.wobbleSpeed === 'number' ? clamp(o.wobbleSpeed, 0.2, 4) : 1,
          r: typeof o.r === 'number' ? clamp(o.r, 0.2, FLAKE_R_ABS_MAX) : 1,
          hueT: typeof o.hueT === 'number' ? clamp01(o.hueT) : 0.5,
        };
      });
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (typeof state.gust === 'number') this.gust = clamp(state.gust, 0, 2);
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

    const softGlow = typeof params.softGlow === 'boolean' ? params.softGlow : true;
    const n = this.flakes.length;
    const glowAmt = softGlow ? clamp(this.glowPulse, 0, 1) : 0;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    for (let i = 0; i < n; i++) {
      const f = this.flakes[i]!;
      const baseHex = interpolatePaletteColor(palette, f.hueT + i * 0.002);
      const fill = snowFlakeFillFromPalette(baseHex, f.r);
      const alpha = clamp(0.35 + Math.min(f.r, 8) * 0.22, 0.28, 0.95);

      if (glowAmt > 0.035) {
        const haloR = f.r * (2.4 + glowAmt * 2.2);
        const haloAlpha = alpha * glowAmt * (0.22 + Math.min(f.r, 10) * 0.08);
        ctx.beginPath();
        ctx.arc(f.x, f.y, haloR, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.globalAlpha = clamp(haloAlpha, 0.04, 0.55);
        ctx.shadowBlur = 0;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.globalAlpha = alpha;
      if (glowAmt > 0.06) {
        ctx.shadowBlur = Math.min(72, 6 + f.r * 5 * glowAmt);
        ctx.shadowColor = fill;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function clamp01(x: number): number {
  return clamp(x, 0, 1);
}

export const snowEffectDefinition = {
  ctor: SnowEffect,
  icon: '❄',
  label: { en: 'Snow', ru: 'Снег' },
  category: 'weather',
  fullscreen: true,
  audioBias: { bassBoost: 0.85, trebleBoost: 1.15, speed: 0.95 },
  stateful: true,
  defaultPalette: 'mono',
  params: {
    flakeCount: {
      type: 'number',
      label: { en: 'Flakes', ru: 'Хлопьев' },
      default: 160,
      min: 40,
      max: 320,
      step: 4,
    },
    flakeMaxSize: {
      type: 'number',
      label: { en: 'Max flake size (px radius @1080h)', ru: 'Макс. размер хлопьев (радиус, px @1080h)' },
      default: 1.9,
      min: 0.55,
      max: 30,
      step: 0.1,
    },
    fallSpeed: {
      type: 'number',
      label: { en: 'Fall speed', ru: 'Скорость падения' },
      default: 1,
      min: 0.35,
      max: 2.2,
      step: 0.05,
    },
    windAmount: {
      type: 'number',
      label: { en: 'Wind (audio)', ru: 'Ветер (аудио)' },
      default: 0.75,
      min: 0,
      max: 1.5,
      step: 0.05,
    },
    wobble: {
      type: 'number',
      label: { en: 'Sway', ru: 'Покачивание' },
      default: 0.65,
      min: 0,
      max: 1.2,
      step: 0.05,
    },
    softGlow: {
      type: 'boolean',
      label: { en: 'Soft glow on hits', ru: 'Мягкое свечение на ударах' },
      default: true,
    },
  },
} satisfies EffectDefinition;
