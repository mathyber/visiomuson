import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const TWO_PI = Math.PI * 2;

type Resolved = {
  beamCount: number;
  layout: 'circle' | 'fan';
  fanArcDeg: number;
  lengthScale: number;
  beamWidth: number;
  glow: number;
  spinSpeed: number;
  beatWobble: number;
};

export class LaserFanEffect extends BaseEffect {
  readonly name = 'Laser Fan';

  private spinPhase = 0;
  private advancedInTick = false;

  tick(
    data: AudioData,
    _width: number,
    _height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    const r = resolve(params);
    const frame = clamp((data.deltaTime || 1 / 60) * 60, 0.45, 2.8);
    const bpmFactor = 1;
    this.spinPhase += frame * r.spinSpeed * 0.018 * bpmFactor;
    this.spinPhase = this.spinPhase % TWO_PI;
    this.advancedInTick = true;
  }

  getState(): EffectState {
    return { spinPhase: this.spinPhase };
  }

  setState(state: EffectState): void {
    if (typeof state.spinPhase === 'number' && Number.isFinite(state.spinPhase)) {
      this.spinPhase = state.spinPhase % TWO_PI;
    }
    this.advancedInTick = false;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    if (!this.advancedInTick) {
      this.tick(data, width, height, palette, params);
    }
    this.advancedInTick = false;

    const r = resolve(params);
    const colors = palette.length > 0 ? palette : ['#7af0ff', '#ff4da6', '#fff6a8'];
    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const maxReach = minDim * 0.52 * r.lengthScale;

    const { level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const bass = clamp01(data.bass);
    const hitBoost = clamp01(crossingLevel * 1.5);
    const flash = hitBoost;
    const wobble = 0;

    const fanArcRad = (clamp(r.fanArcDeg, 90, 360) * Math.PI) / 180;
    const arcRad = r.layout === 'circle' ? TWO_PI : fanArcRad;
    const fanStart = -Math.PI / 2 - fanArcRad * 0.5;
    const spectrum = data.octaveBands;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < r.beamCount; i++) {
      const specT = (i + 0.5) / r.beamCount;
      let angle: number;
      if (r.layout === 'circle') {
        angle = this.spinPhase + (i / r.beamCount) * TWO_PI + wobble;
      } else {
        const edgeT = r.beamCount <= 1 ? 0.5 : i / (r.beamCount - 1);
        angle = fanStart + edgeT * arcRad + this.spinPhase + wobble;
      }
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const raw = sampleSpectrum(spectrum, specT);
      const level = clamp01(Math.pow(raw, 0.82) * (0.55 + bass * 0.35) + flash * 0.42);
      const reach = maxReach * (0.28 + level * 0.92) * (1 + flash * 0.22);

      const color = colors[i % colors.length] ?? '#ffffff';
      const x1 = cx + cos * (minDim * 0.04);
      const y1 = cy + sin * (minDim * 0.04);
      const x2 = cx + cos * reach;
      const y2 = cy + sin * reach;

      const lw = minDim * (0.0018 + r.beamWidth * 0.004) * (0.75 + level * 0.85 + flash * 0.4);
      const blur = minDim * (0.006 + r.glow * 0.055) * (0.6 + level * 0.9);

      const g = ctx.createLinearGradient(x1, y1, x2, y2);
      g.addColorStop(0, withAlpha(color, 0.92));
      g.addColorStop(0.35, withAlpha(brightenScreen(color, 0.35), 0.78));
      g.addColorStop(1, withAlpha(color, 0.02));

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = g;
      ctx.lineWidth = lw;
      ctx.shadowColor = withAlpha(brightenScreen(color, 0.5), 0.55);
      ctx.shadowBlur = blur;
      ctx.stroke();
    }

    if (flash > 0.08) {
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * (0.08 + flash * 0.12));
      const c0 = colors[0] ?? '#ffffff';
      core.addColorStop(0, withAlpha(brightenScreen(c0, 0.6), 0.35 + flash * 0.35));
      core.addColorStop(1, withAlpha(c0, 0));
      ctx.shadowBlur = 0;
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * (0.1 + flash * 0.14), 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

function resolve(params: EffectParams): Resolved {
  const layoutRaw = params.layout;
  const layout = layoutRaw === 'fan' ? 'fan' : 'circle';
  return {
    beamCount: Math.round(clamp(readNum(params, 'beamCount', 40), 8, 72)),
    layout,
    fanArcDeg: clamp(readNum(params, 'fanArcDeg', 220), 90, 360),
    lengthScale: clamp(readNum(params, 'lengthScale', 1), 0.45, 1.75),
    beamWidth: clamp(readNum(params, 'beamWidth', 1), 0.35, 2.2),
    glow: clamp(readNum(params, 'glow', 1), 0, 2),
    spinSpeed: clamp(readNum(params, 'spinSpeed', 1), -2.5, 2.5),
    beatWobble: clamp(readNum(params, 'beatWobble', 1), 0, 2),
  };
}

function readNum(params: EffectParams, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function sampleSpectrum(spectrum: Float32Array, t: number): number {
  const scaled = clamp(t, 0, 1) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return clamp01((spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

type Rgb = { r: number; g: number; b: number };

function parseColor(color: string): Rgb | null {
  const trimmed = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hex) {
    const raw =
      hex[1].length === 3 ? hex[1].split('').map((ch) => ch + ch).join('') : hex[1];
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
    };
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgb) {
    return {
      r: clamp(Math.round(Number(rgb[1])), 0, 255),
      g: clamp(Math.round(Number(rgb[2])), 0, 255),
      b: clamp(Math.round(Number(rgb[3])), 0, 255),
    };
  }
  return null;
}

function brightenScreen(color: string, amount: number): string {
  const p = parseColor(color);
  if (!p) return color;
  const k = clamp01(amount);
  const lift = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${lift(p.r)}, ${lift(p.g)}, ${lift(p.b)})`;
}

function withAlpha(color: string, alpha: number): string {
  const p = parseColor(color);
  if (!p) return `rgba(255,255,255,${clamp(alpha, 0, 1)})`;
  return `rgba(${p.r},${p.g},${p.b},${clamp(alpha, 0, 1)})`;
}

export const laserFanEffectDefinition = {
  ctor: LaserFanEffect,
  icon: '✦',
  label: { en: 'Laser Fan', ru: 'Лучевой веер' },
  category: 'light',
  audioBias: { bassBoost: 1.15, trebleBoost: 1.05, speed: 1.05 },
  stateful: true,
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.42,
    power: 2.0,
    amplitude: 1.05,
  },
  params: {
    layout: {
      type: 'select',
      label: { en: 'Layout', ru: 'Разметка' },
      default: 'circle',
      options: [
        { value: 'circle', label: { en: 'Full circle', ru: 'Полный круг' } },
        { value: 'fan', label: { en: 'Fan (arc)', ru: 'Веер (дуга)' } },
      ],
    },
    beamCount: {
      type: 'number',
      label: { en: 'Beams', ru: 'Лучей' },
      default: 40,
      min: 8,
      max: 72,
      step: 1,
    },
    fanArcDeg: {
      type: 'number',
      label: { en: 'Fan arc (°)', ru: 'Дуга веера (°)' },
      default: 220,
      min: 90,
      max: 360,
      step: 5,
      visibleWhen: { field: 'layout', equals: 'fan' },
    },
    lengthScale: {
      type: 'number',
      label: { en: 'Reach', ru: 'Дальность' },
      default: 1,
      min: 0.45,
      max: 1.75,
      step: 0.05,
    },
    beamWidth: {
      type: 'number',
      label: { en: 'Beam width', ru: 'Толщина луча' },
      default: 1,
      min: 0.35,
      max: 2.2,
      step: 0.05,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
    spinSpeed: {
      type: 'number',
      label: { en: 'Spin', ru: 'Вращение' },
      default: 1,
      min: -2.5,
      max: 2.5,
      step: 0.05,
    },
    beatWobble: {
      type: 'number',
      label: { en: 'Beat wobble', ru: 'Качание по биту' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
