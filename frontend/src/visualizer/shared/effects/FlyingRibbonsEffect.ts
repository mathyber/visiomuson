import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { toRgba } from '../renderUtils.js';

// Each ribbon has a FIXED direction and never spawns/resets — it's sampled every frame
// across the full depth range from Z_NEAR (at the camera) to Z_MAX (an approximation of
// the vanishing point), so the strip itself always looks infinitely long. "Flight" comes
// from a travelling brightness pulse that scrolls along the ribbon's length over time,
// not from any point of the geometry actually moving toward the camera.
type Ribbon = {
  x: number;
  y: number;
  waveSeed: number;
  waveFreqJitter: number;
  colorSeed: number;
  pulseOffset: number; // 0..1 stagger so ribbons don't all pulse in sync
};

type Pt = { x: number; y: number };

const TWO_PI = Math.PI * 2;
const SEGMENTS = 22;
const Z_NEAR = 0.02;
const Z_MAX = 60; // stands in for "infinity" — projects very close to the vanishing point
const PULSE_SIGMA = 0.09;
const SCROLL_RATE = 0.28; // pulse loops/sec at baseSpeed=1, no audio boost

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

function spawnRibbon(rng: () => number): Ribbon {
  const angle = rng() * TWO_PI;
  const rUnit = 0.06 + rng() * 0.3;
  return {
    x: Math.cos(angle) * rUnit,
    y: Math.sin(angle) * rUnit,
    waveSeed: rng() * TWO_PI,
    waveFreqJitter: 0.7 + rng() * 0.6,
    colorSeed: Math.floor(rng() * 1000),
    pulseOffset: rng(),
  };
}

/** Circular distance in [0, 0.5] between two points on a [0,1) loop. */
function loopDist(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 1 - d);
}

export class FlyingRibbonsEffect extends BaseEffect {
  readonly name = 'Infinite Ribbons';

  private ribbons: Ribbon[] = [];
  private globalPhase = 0;
  private scrollPhase = 0; // 0..1, loops forever — position of the travelling pulse

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      ribbonCount: clamp(Math.round(numParam(params, 'ribbonCount', 14)), 4, 40),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.7), 0, 2),
      ribbonWidth: clamp(numParam(params, 'ribbonWidth', 1), 0.3, 3),
      waveAmount: clamp(numParam(params, 'waveAmount', 1), 0, 2.5),
      waveSpeed: clamp(numParam(params, 'waveSpeed', 1), 0.2, 3),
    };
  }

  private ensureRibbonCount(target: number): void {
    const rng = this.rng.bind(this);
    while (this.ribbons.length < target) this.ribbons.push(spawnRibbon(rng));
    while (this.ribbons.length > target) this.ribbons.pop();
  }

  private step(dt: number, data: AudioData, p: ReturnType<FlyingRibbonsEffect['resolveParams']>): void {
    this.ensureRibbonCount(p.ribbonCount);
    this.globalPhase += dt * p.waveSpeed * (0.6 + (data.treble ?? 0) * 0.8);

    const audioMul = clamp(1 + ((data.energySmoothed ?? 0) - 0.3) * p.audioSpeedBoost, 0.3, 3);
    const scrollRate = SCROLL_RATE * audioMul;
    this.scrollPhase = (this.scrollPhase + scrollRate * dt) % 1;
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      ribbons: this.ribbons.map((r) => ({ ...r })),
      globalPhase: this.globalPhase,
      scrollPhase: this.scrollPhase,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.ribbons;
    if (Array.isArray(raw)) {
      this.ribbons = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          waveSeed: typeof o.waveSeed === 'number' ? o.waveSeed : 0,
          waveFreqJitter: typeof o.waveFreqJitter === 'number' ? clamp(o.waveFreqJitter, 0.3, 2) : 1,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          pulseOffset: typeof o.pulseOffset === 'number' ? clamp01(o.pulseOffset) : 0,
        }];
      });
    }
    if (typeof state.globalPhase === 'number') this.globalPhase = state.globalPhase;
    if (typeof state.scrollPhase === 'number') this.scrollPhase = ((state.scrollPhase % 1) + 1) % 1;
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
    const fallback = '#ffd166';
    const logRange = Math.log(Z_MAX / Z_NEAR);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const ribbon of this.ribbons) {
      const dirLen = Math.hypot(ribbon.x, ribbon.y) || 1;
      const perpX = -(ribbon.y / dirLen);
      const perpY = ribbon.x / dirLen;
      const color = getPaletteColor(palette, ribbon.colorSeed, fallback);
      const pulseCenter = (this.scrollPhase + ribbon.pulseOffset) % 1;

      const centerPts: Pt[] = [];
      const leftPts: Pt[] = [];
      const rightPts: Pt[] = [];
      const alphas: number[] = [];

      for (let i = 0; i <= SEGMENTS; i++) {
        const t = i / SEGMENTS; // 0 = tail (toward the vanishing point), 1 = head (at the camera)
        const z = Z_NEAR * Math.exp(logRange * (1 - t));
        const proximity = clamp01(1 - z);

        const baseX = cx + (ribbon.x / z) * projectionScale;
        const baseY = cy + (ribbon.y / z) * projectionScale;

        const waveWidthPx = minDim * (0.015 + proximity * 0.09) * p.waveAmount;
        const waveAmt = Math.sin(t * 6 * ribbon.waveFreqJitter + ribbon.waveSeed + this.globalPhase) * waveWidthPx;

        const px = baseX + perpX * waveAmt;
        const py = baseY + perpY * waveAmt;
        centerPts.push({ x: px, y: py });

        const halfWidth = p.ribbonWidth * (2 + proximity * 16) * resScale * (0.4 + t * 0.6);
        leftPts.push({ x: px + perpX * halfWidth, y: py + perpY * halfWidth });
        rightPts.push({ x: px - perpX * halfWidth, y: py - perpY * halfWidth });

        const baseAlpha = clamp(0.08 + proximity * 0.42, 0, 0.7);
        const pulseGlow = Math.exp(-(loopDist(t, pulseCenter) ** 2) / (2 * PULSE_SIGMA * PULSE_SIGMA));
        alphas.push(clamp01(baseAlpha + pulseGlow * 0.35));
      }

      for (let i = 0; i < SEGMENTS; i++) {
        const a0 = alphas[i];
        const a1 = alphas[i + 1];
        if (a0 < 0.01 && a1 < 0.01) continue;
        // Gradient endpoints match the neighbouring segments' alpha exactly, so
        // adjacent quads blend continuously instead of showing a flat-fill step
        // at the shared edge (the visible "seam" between ribbon parts).
        const grad = ctx.createLinearGradient(centerPts[i].x, centerPts[i].y, centerPts[i + 1].x, centerPts[i + 1].y);
        grad.addColorStop(0, toRgba(color, a0));
        grad.addColorStop(1, toRgba(color, a1));
        ctx.beginPath();
        ctx.moveTo(leftPts[i].x, leftPts[i].y);
        ctx.lineTo(leftPts[i + 1].x, leftPts[i + 1].y);
        ctx.lineTo(rightPts[i + 1].x, rightPts[i + 1].y);
        ctx.lineTo(rightPts[i].x, rightPts[i].y);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const flyingRibbonsEffectDefinition = {
  ctor: FlyingRibbonsEffect,
  icon: '≈',
  label: { en: 'Infinite Ribbons', ru: 'Бесконечные ленты' },
  category: 'perspective',
  fullscreen: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 1.0, speed: 1.0 },
  stateful: true,
  params: {
    ribbonCount: {
      type: 'number',
      label: { en: 'Ribbons', ru: 'Лент' },
      default: 14,
      min: 4,
      max: 40,
      step: 1,
    },
    audioSpeedBoost: {
      type: 'number',
      label: { en: 'Speed (audio)', ru: 'Скорость (аудио)' },
      default: 0.7,
      min: 0,
      max: 2,
      step: 0.05,
    },
    ribbonWidth: {
      type: 'number',
      label: { en: 'Ribbon width', ru: 'Ширина ленты' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
    waveAmount: {
      type: 'number',
      label: { en: 'Twist amount', ru: 'Сила изгиба' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    waveSpeed: {
      type: 'number',
      label: { en: 'Twist speed', ru: 'Скорость изгиба' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
