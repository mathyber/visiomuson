import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

type Ring = {
  id: number;
  ageSec: number; // negative while waiting out the stagger delay
  lifeSec: number;
  strength: number; // 0..1, scales opacity/width from the triggering hit's crossing level
  colorSeed: number;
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

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

export class ShockwaveEffect extends BaseEffect {
  readonly name = 'Shockwave';

  private rings: Ring[] = [];
  private prevActive = false;
  private hitCount = 0;
  private flash = 0; // decaying centre-flash intensity, independent of ring lifetime

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      ringsPerHit: clamp(Math.round(numParam(params, 'ringsPerHit', 2)), 1, 5),
      lifeSec: clamp(numParam(params, 'lifeSec', 0.7), 0.15, 2.5),
      staggerSec: clamp(numParam(params, 'staggerSec', 0.08), 0, 0.4),
      maxRadiusRatio: clamp(numParam(params, 'maxRadiusRatio', 0.75), 0.15, 1.5),
      ringWidth: clamp(numParam(params, 'ringWidth', 14), 1, 60),
      coreFlash: typeof params.coreFlash === 'boolean' ? params.coreFlash : true,
      glow: clamp(numParam(params, 'glow', 18), 0, 60),
    };
  }

  private spawnHit(p: ReturnType<ShockwaveEffect['resolveParams']>, crossingLevel: number): void {
    const strength = clamp01(0.55 + crossingLevel * 0.6);
    for (let i = 0; i < p.ringsPerHit; i++) {
      this.rings.push({
        id: this.hitCount * 10 + i,
        ageSec: -i * p.staggerSec,
        lifeSec: p.lifeSec,
        strength,
        colorSeed: this.hitCount + i,
      });
    }
    this.hitCount++;
    this.flash = 1;
  }

  private step(dt: number, data: AudioData, p: ReturnType<ShockwaveEffect['resolveParams']>): void {
    const { active, level } = resolveCrossings(data, p.sources);
    if (active && !this.prevActive) this.spawnHit(p, level);
    this.prevActive = active;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].ageSec += dt;
      if (this.rings[i].ageSec >= this.rings[i].lifeSec) this.rings.splice(i, 1);
    }
    this.flash *= Math.exp(-9 * dt);
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      rings: this.rings.map((r) => ({ ...r })),
      prevActive: this.prevActive,
      hitCount: this.hitCount,
      flash: this.flash,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.rings;
    if (Array.isArray(raw)) {
      this.rings = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const lifeSec = typeof o.lifeSec === 'number' ? clamp(o.lifeSec, 0.05, 5) : 0.7;
        const ageSec = typeof o.ageSec === 'number' ? o.ageSec : 0;
        if (ageSec >= lifeSec) return [];
        return [{
          id: typeof o.id === 'number' ? o.id : 0,
          ageSec,
          lifeSec,
          strength: typeof o.strength === 'number' ? clamp01(o.strength) : 0.7,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
        }];
      });
    }
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.hitCount === 'number') this.hitCount = state.hitCount;
    if (typeof state.flash === 'number') this.flash = clamp01(state.flash);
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
    const fallbackColor = '#9fd8ff';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    if (p.coreFlash && this.flash > 0.01) {
      const flashColor = getPaletteColor(palette, this.hitCount, fallbackColor);
      const r = minDim * (0.02 + this.flash * 0.05);
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      gradient.addColorStop(0, toRgba('#ffffff', this.flash * 0.9));
      gradient.addColorStop(0.5, toRgba(flashColor, this.flash * 0.55));
      gradient.addColorStop(1, toRgba(flashColor, 0));
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
    }

    for (const ring of this.rings) {
      if (ring.ageSec < 0) continue;
      const t = clamp01(ring.ageSec / ring.lifeSec);
      const ease = 1 - (1 - t) * (1 - t);
      const radius = minDim * p.maxRadiusRatio * ease * 0.5;
      if (radius < 0.5) continue;
      const alpha = Math.pow(1 - t, 1.4) * ring.strength;
      if (alpha < 0.01) continue;
      const lineWidth = Math.max(0.5, p.ringWidth * (1 - t * 0.65) * (height / 1080));
      const color = getPaletteColor(palette, ring.colorSeed, fallbackColor);

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = toRgba(color, clamp01(alpha));
      ctx.lineWidth = lineWidth;
      if (p.glow > 0) {
        ctx.shadowBlur = p.glow * alpha;
        ctx.shadowColor = toRgba(color, alpha);
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.restore();
  }
}

export const shockwaveEffectDefinition = {
  ctor: ShockwaveEffect,
  icon: '◎',
  label: { en: 'Shockwave', ru: 'Ударная волна' },
  category: 'beat',
  audioBias: { bassBoost: 1.4, trebleBoost: 0.6, speed: 1.0 },
  stateful: true,
  params: {
    ringsPerHit: {
      type: 'number',
      label: { en: 'Rings per hit', ru: 'Колец за удар' },
      default: 2,
      min: 1,
      max: 5,
      step: 1,
    },
    staggerSec: {
      type: 'number',
      label: { en: 'Ring stagger (s)', ru: 'Задержка между кольцами (с)' },
      default: 0.08,
      min: 0,
      max: 0.4,
      step: 0.01,
    },
    lifeSec: {
      type: 'number',
      label: { en: 'Lifetime (s)', ru: 'Длительность (с)' },
      default: 0.7,
      min: 0.15,
      max: 2.5,
      step: 0.05,
    },
    maxRadiusRatio: {
      type: 'number',
      label: { en: 'Max radius', ru: 'Макс. радиус' },
      default: 0.75,
      min: 0.15,
      max: 1.5,
      step: 0.05,
    },
    ringWidth: {
      type: 'number',
      label: { en: 'Ring width', ru: 'Толщина кольца' },
      default: 14,
      min: 1,
      max: 60,
      step: 1,
    },
    coreFlash: {
      type: 'boolean',
      label: { en: 'Centre flash', ru: 'Вспышка в центре' },
      default: true,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 18,
      min: 0,
      max: 60,
      step: 1,
    },
  },
} satisfies EffectDefinition;
