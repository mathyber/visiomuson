import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const TWO_PI = Math.PI * 2;

type ResolvedParams = {
  strips: number;
  spread: number;
  glow: number;
  motion: number;
  brightness: number;
  ribbonWidth: number;
};

type Rgb = {
  r: number;
  g: number;
  b: number;
};

export class PrismCurtainEffect extends BaseEffect {
  readonly name = 'Prism Curtain';

  private phase = 0;
  private advancedInTick = false;

  tick(
    data: AudioData,
    _width: number,
    _height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    this.advance(data, resolveParams(params));
    this.advancedInTick = true;
  }

  getState(): EffectState {
    return { phase: this.phase };
  }

  setState(state: EffectState): void {
    if (typeof state.phase === 'number' && Number.isFinite(state.phase)) {
      this.phase = state.phase;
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
    const settings = resolveParams(params);
    const { level: beatFlash } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    if (!this.advancedInTick) {
      this.advance(data, settings);
    }
    this.advancedInTick = false;

    const colors = palette.length > 0 ? palette : ['#69e6ff', '#ff5cab', '#ffe27a'];
    const minDim = Math.min(width, height);
    const energy = clamp01(data.energySmoothed);
    const air = clamp01(data.air);
    const centroid = clamp01(data.spectralCentroid);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const span = width * settings.spread;
    const left = (width - span) * 0.5;
    const top = -height * 0.08;
    const bottom = height * 1.08;

    ctx.shadowBlur = 0;

    for (let i = 0; i < settings.strips; i += 1) {
      const t = (i + 0.5) / settings.strips;
      const band = sampleSpectrum(data.octaveBands, t);
      const level = clamp01(Math.pow(band, 0.72) * 0.72 + energy * 0.16 + beatFlash * 0.22);
      const color = getColor(colors, i);
      const x = left + t * span;
      const phase = this.phase * (0.78 + settings.motion * 0.38) + i * 0.47 + centroid * 1.9;
      const sway = Math.sin(phase) * minDim * (0.018 + level * 0.07) * settings.motion;
      const cp1x = x + sway + Math.cos(phase * 0.72) * minDim * 0.035 * settings.motion;
      const cp2x = x - sway * 0.82 + Math.sin(phase * 0.57 + i) * minDim * 0.045 * settings.motion;
      const endX = x + Math.sin(phase * 0.39 + 2.1) * minDim * 0.026 * settings.motion;

      const alpha = (0.13 + level * 0.32 + beatFlash * 0.06) * settings.brightness;
      const lineWidth = minDim * (0.0032 + settings.ribbonWidth * 0.004 + level * settings.ribbonWidth * 0.007);

      const gradient = ctx.createLinearGradient(x, top, endX, bottom);
      gradient.addColorStop(0, withAlpha(color, 0));
      gradient.addColorStop(0.18, withAlpha(color, alpha * 0.56));
      gradient.addColorStop(0.5, withAlpha(brighten(color, 0.22), alpha));
      gradient.addColorStop(0.82, withAlpha(color, alpha * 0.58));
      gradient.addColorStop(1, withAlpha(color, 0));

      if (settings.glow > 0.01) {
        const glowAlpha = alpha * (0.13 + level * 0.14) * settings.glow;
        const glowWidth = lineWidth * (2.2 + settings.glow * 2.4);
        const glowGradient = ctx.createLinearGradient(x, top, endX, bottom);
        glowGradient.addColorStop(0, withAlpha(color, 0));
        glowGradient.addColorStop(0.24, withAlpha(color, glowAlpha * 0.42));
        glowGradient.addColorStop(0.5, withAlpha(color, glowAlpha));
        glowGradient.addColorStop(0.76, withAlpha(color, glowAlpha * 0.42));
        glowGradient.addColorStop(1, withAlpha(color, 0));

        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.bezierCurveTo(cp1x, height * 0.2, cp2x, height * 0.74, endX, bottom);
        ctx.strokeStyle = glowGradient;
        ctx.lineWidth = glowWidth;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.bezierCurveTo(cp1x, height * 0.2, cp2x, height * 0.74, endX, bottom);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = lineWidth;
      ctx.stroke();

      if (level > 0.62 || (i % 5 === 0 && settings.glow > 1.05)) {
        const coreAlpha = (0.12 + level * 0.22 + air * 0.06) * settings.brightness;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.bezierCurveTo(cp1x, height * 0.2, cp2x, height * 0.74, endX, bottom);
        ctx.strokeStyle = withAlpha(brighten(color, 0.58), coreAlpha);
        ctx.lineWidth = Math.max(0.7, lineWidth * 0.28);
        ctx.stroke();
      }
    }

    const shimmerCount = Math.round(4 + air * 6);
    for (let i = 0; i < shimmerCount; i += 1) {
      const t = (i + 0.5) / shimmerCount;
      const phase = this.phase * 1.7 + i * 2.31;
      const x = left + ((t + Math.sin(phase) * 0.025 + 1) % 1) * span;
      const y = height * (0.18 + ((Math.sin(phase * 0.63 + 1.2) + 1) * 0.32));
      const sparkle = Math.max(0, Math.sin(phase + air * 1.8)) * (0.14 + air * 0.3 + beatFlash * 0.18);
      if (sparkle <= 0.02) continue;

      const radius = minDim * (0.0025 + sparkle * 0.007);
      const color = getColor(colors, i + 2);
      ctx.fillStyle = withAlpha(brighten(color, 0.55), sparkle * 0.75 * settings.brightness);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  private advance(data: AudioData, settings: ResolvedParams): void {
    const frame = clamp((data.deltaTime || 1 / 60) * 60, 0.35, 2.8);
    const bpmFactor = 1;
    const energy = clamp01(data.energySmoothed);
    const air = clamp01(data.air);
    this.phase += frame * settings.motion * bpmFactor * (0.006 + energy * 0.011 + air * 0.004);
  }
}

function resolveParams(params: EffectParams): ResolvedParams {
  return {
    strips: Math.round(clamp(readNumber(params, 'strips', 18), 1, 32)),
    spread: clamp(readNumber(params, 'spread', 0.92), 0.55, 1.25),
    glow: clamp(readNumber(params, 'glow', 0.9), 0, 2),
    motion: clamp(readNumber(params, 'motion', 0.85), 0, 2),
    brightness: clamp(readNumber(params, 'brightness', 1), 0.25, 1.8),
    ribbonWidth: clamp(readNumber(params, 'ribbonWidth', 1), 0.35, 2.2),
  };
}

function readNumber(params: EffectParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sampleSpectrum(spectrum: Float32Array, t: number): number {
  if (spectrum.length === 0) return 0;
  const scaled = clamp(t, 0, 1) * (spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return clamp01((spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac);
}

function getColor(colors: string[], index: number): string {
  return colors[((index % colors.length) + colors.length) % colors.length] ?? '#ffffff';
}

function brighten(color: string, amount: number): string {
  const parsed = parseColor(color);
  if (!parsed) return color;
  const mix = clamp01(amount);
  const blend = (value: number) => Math.round(value + (255 - value) * mix);
  return `rgb(${blend(parsed.r)}, ${blend(parsed.g)}, ${blend(parsed.b)})`;
}

function withAlpha(color: string, alpha: number): string {
  const parsed = parseColor(color);
  if (!parsed) return `rgba(255, 255, 255, ${clamp(alpha, 0, 1)})`;
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${clamp(alpha, 0, 1)})`;
}

function parseColor(color: string): Rgb | null {
  const trimmed = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hex) {
    const raw = hex[1].length === 3
      ? hex[1].split('').map((char) => char + char).join('')
      : hex[1];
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

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export const prismCurtainEffectDefinition = {
  ctor: PrismCurtainEffect,
  icon: '~',
  label: { en: 'Prism Curtain', ru: 'Призматическая завеса' },
  category: 'light',
  fullscreen: true,
  audioBias: { bassBoost: 0.85, trebleBoost: 1.15, speed: 0.8 },
  stateful: true,
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.5,
    power: 1.8,
    amplitude: 1.05,
  },
  params: {
    strips: {
      type: 'number',
      label: { en: 'Strips', ru: 'Полосы' },
      default: 18,
      min: 1,
      max: 32,
      step: 1,
    },
    spread: {
      type: 'number',
      label: { en: 'Spread', ru: 'Размах' },
      default: 0.92,
      min: 0.55,
      max: 1.25,
      step: 0.05,
    },
    ribbonWidth: {
      type: 'number',
      label: { en: 'Ribbon width', ru: 'Толщина лент' },
      default: 1,
      min: 0.35,
      max: 2.2,
      step: 0.05,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0.9,
      min: 0,
      max: 2,
      step: 0.05,
    },
    motion: {
      type: 'number',
      label: { en: 'Motion', ru: 'Движение' },
      default: 0.85,
      min: 0,
      max: 2,
      step: 0.05,
    },
    brightness: {
      type: 'number',
      label: { en: 'Brightness', ru: 'Яркость' },
      default: 1,
      min: 0.25,
      max: 1.8,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
