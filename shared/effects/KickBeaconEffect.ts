import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioAnalysisSourceName, AudioData } from '../audioData.js';
import { getSelectedAudioSourceFrame } from '../audioTimelineAdapter.js';

type Ripple = {
  age: number;
  strength: number;
};

type ResolvedParams = {
  source: AudioAnalysisSourceName;
  floorLift: number;
  punch: number;
  rippleSpread: number;
  glow: number;
};

export class KickBeaconEffect extends BaseEffect {
  readonly name = 'Kick Beacon';

  private punch = 0;
  private flash = 0;
  private body = 0;
  private ripples: Ripple[] = [];
  private stateAdvancedInTick = false;

  tick(
    data: AudioData,
    _width: number,
    _height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    this.advance(data, params);
    this.stateAdvancedInTick = true;
  }

  getState(): EffectState {
    return {
      punch: this.punch,
      flash: this.flash,
      body: this.body,
      ripples: this.ripples.map((ripple) => ({ ...ripple })),
    };
  }

  setState(state: EffectState): void {
    this.punch = asFinite(state.punch);
    this.flash = asFinite(state.flash);
    this.body = asFinite(state.body);
    this.ripples = Array.isArray(state.ripples)
      ? state.ripples.flatMap((ripple) => {
        if (!ripple || typeof ripple !== 'object') return [];
        const age = typeof ripple.age === 'number' ? clamp01(ripple.age) : 0;
        const strength = typeof ripple.strength === 'number' ? clamp(ripple.strength, 0, 1.5) : 0;
        if (strength <= 0.01 || age >= 1) return [];
        return [{ age, strength }];
      })
      : [];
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
      this.advance(data, params);
    }
    this.stateAdvancedInTick = false;

    const settings = resolveParams(params);
    const source = getSelectedAudioSourceFrame(data, settings.source);
    const minDim = Math.min(width, height);
    const cx = width * 0.5;
    const baseY = height * (0.78 - settings.floorLift * 0.12);
    const bass = clamp01(source.bass);
    const kick = clamp01(source.kick);
    const subBass = clamp01(source.subBass);
    const impact = clamp01(source.feltImpact);
    const onset = clamp01(source.onsetStrength);
    const shimmer = clamp01(source.spectralFlux * 0.8 + data.presence * 0.2);

    const primary = palette[0] ?? '#ffb000';
    const accent = palette[1] ?? '#ff6a00';
    const hot = palette[2] ?? '#fff0c2';

    const floorWidth = width * (0.2 + bass * 0.08 + this.body * 0.06);
    const floorHeight = minDim * (0.014 + this.flash * 0.025);
    const columnWidth = width * (0.045 + subBass * 0.03 + this.body * 0.025);
    const columnHeight = height * (0.22 + this.body * 0.2 + this.punch * 0.28 * settings.punch);
    const columnTop = baseY - columnHeight;
    const coreWidth = columnWidth * (0.28 + this.flash * 0.14);
    const flashRadius = minDim * (0.035 + this.flash * 0.07);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const floorGlow = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, floorWidth * 0.9);
    floorGlow.addColorStop(0, withAlpha(hot, 0.32 + this.flash * 0.32 * settings.glow));
    floorGlow.addColorStop(0.45, withAlpha(primary, 0.22 + this.flash * 0.2 * settings.glow));
    floorGlow.addColorStop(1, withAlpha(primary, 0));
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, floorWidth, floorHeight * 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const ripple of this.ripples) {
      const spread = settings.rippleSpread * (0.25 + ripple.age * 0.95);
      const radiusX = width * spread;
      const radiusY = floorHeight * (3.8 + ripple.age * 8);
      const alpha = ripple.strength * Math.pow(1 - ripple.age, 1.5) * 0.55 * settings.glow;
      ctx.beginPath();
      ctx.ellipse(cx, baseY, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.strokeStyle = withAlpha(accent, alpha);
      ctx.lineWidth = Math.max(1, minDim * (0.003 + (1 - ripple.age) * 0.004));
      ctx.shadowColor = withAlpha(accent, alpha);
      ctx.shadowBlur = minDim * (0.015 + ripple.strength * 0.05);
      ctx.stroke();
    }

    const columnGlow = ctx.createLinearGradient(cx, baseY, cx, columnTop);
    columnGlow.addColorStop(0, withAlpha(accent, 0.95));
    columnGlow.addColorStop(0.25, withAlpha(primary, 0.78));
    columnGlow.addColorStop(0.65, withAlpha(hot, 0.42 + shimmer * 0.2));
    columnGlow.addColorStop(1, withAlpha(hot, 0));
    ctx.fillStyle = columnGlow;
    ctx.shadowColor = withAlpha(primary, 0.5 + this.flash * 0.28);
    ctx.shadowBlur = minDim * (0.025 + this.flash * 0.06) * settings.glow;
    fillRoundedRect(ctx, cx - columnWidth * 0.5, columnTop, columnWidth, columnHeight, columnWidth * 0.45);

    const coreGlow = ctx.createLinearGradient(cx, baseY, cx, columnTop);
    coreGlow.addColorStop(0, withAlpha(hot, 1));
    coreGlow.addColorStop(0.3, withAlpha(hot, 0.9));
    coreGlow.addColorStop(1, withAlpha(hot, 0));
    ctx.fillStyle = coreGlow;
    ctx.shadowColor = withAlpha(hot, 0.82);
    ctx.shadowBlur = minDim * (0.012 + this.flash * 0.03) * settings.glow;
    fillRoundedRect(ctx, cx - coreWidth * 0.5, columnTop, coreWidth, columnHeight, coreWidth * 0.5);

    const flashGlow = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, flashRadius);
    flashGlow.addColorStop(0, withAlpha(hot, 0.95));
    flashGlow.addColorStop(0.35, withAlpha(primary, 0.72));
    flashGlow.addColorStop(1, withAlpha(accent, 0));
    ctx.fillStyle = flashGlow;
    ctx.beginPath();
    ctx.arc(cx, baseY, flashRadius, 0, Math.PI * 2);
    ctx.fill();

    const spikeCount = 8;
    const spikeHeight = minDim * (0.045 + this.flash * 0.12 + onset * 0.05);
    const spikeSpread = columnWidth * (0.8 + impact * 0.6);
    ctx.strokeStyle = withAlpha(hot, 0.45 + this.flash * 0.3);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, minDim * 0.004);
    for (let index = 0; index < spikeCount; index++) {
      const t = index / Math.max(1, spikeCount - 1) - 0.5;
      const x = cx + t * spikeSpread * 2;
      const reach = spikeHeight * (1 - Math.abs(t) * 0.5) * (0.7 + this.flash * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, baseY - floorHeight * 0.6);
      ctx.lineTo(x, baseY - reach);
      ctx.stroke();
    }

    ctx.restore();

    ctx.save();
    ctx.strokeStyle = withAlpha(hot, 0.18 + kick * 0.18 + this.flash * 0.14);
    ctx.lineWidth = Math.max(1, minDim * 0.002);
    ctx.beginPath();
    ctx.moveTo(cx - floorWidth * 0.95, baseY);
    ctx.lineTo(cx + floorWidth * 0.95, baseY);
    ctx.stroke();
    ctx.restore();
  }

  private advance(data: AudioData, params: EffectParams): void {
    const settings = resolveParams(params);
    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const frameScale = dt * 60;
    const source = getSelectedAudioSourceFrame(data, settings.source);
    const kick = clamp01(source.kick);
    const subBass = clamp01(source.subBass);
    const impact = clamp01(source.feltImpact);
    const hitStrength = clamp01(source.feltHitStrength);
    const onset = clamp01(source.onsetStrength);
    const bodyTarget = clamp01(subBass * 0.7 + kick * 0.45 + source.energySmoothed * 0.18);
    const punchTarget = clamp01(kick * 0.55 + impact * 0.75 + hitStrength * 0.9 + onset * 0.22);
    const flashTarget = clamp01(impact * 0.85 + hitStrength * 0.9 + onset * 0.3);

    this.body += (bodyTarget - this.body) * (bodyTarget > this.body ? 0.16 : 0.08) * frameScale;
    this.punch += (punchTarget - this.punch) * (punchTarget > this.punch ? 0.42 : 0.12) * frameScale;
    this.flash += (flashTarget - this.flash) * (flashTarget > this.flash ? 0.5 : 0.18) * frameScale;

    if (source.feltHit || hitStrength > 0.48 || (kick > 0.62 && onset > 0.18)) {
      this.ripples.push({
        age: 0,
        strength: clamp(0.42 + hitStrength * 0.4 + impact * 0.28, 0.3, 1.15) * settings.glow,
      });
    }

    this.ripples = this.ripples
      .map((ripple) => ({
        age: ripple.age + dt * (1.1 + settings.rippleSpread * 1.4),
        strength: Math.max(0, ripple.strength - dt * 0.18),
      }))
      .filter((ripple) => ripple.age < 1 && ripple.strength > 0.03)
      .slice(-5);
  }
}

function resolveParams(params: EffectParams): ResolvedParams {
  return {
    source: readSource(params, 'source', 'realtime'),
    floorLift: clamp(readNumber(params, 'floorLift', 0.5), 0, 1.2),
    punch: clamp(readNumber(params, 'punch', 1), 0.4, 2),
    rippleSpread: clamp(readNumber(params, 'rippleSpread', 0.32), 0.16, 0.7),
    glow: clamp(readNumber(params, 'glow', 1), 0.2, 2),
  };
}

function readNumber(params: EffectParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' ? value : fallback;
}

function readSource(params: EffectParams, key: string, fallback: AudioAnalysisSourceName): AudioAnalysisSourceName {
  const value = params[key];
  return value === 'meyda' || value === 'essentia' || value === 'realtime' ? value : fallback;
}

function fillRoundedRect(ctx: Ctx2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function withAlpha(color: string, alpha: number): string {
  const rgb = parseColor(color);
  if (!rgb) return `rgba(255, 255, 255, ${clamp(alpha, 0, 1)})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1)})`;
}

function parseColor(color: string): { r: number; g: number; b: number } | null {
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

  const rgb = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (!rgb) return null;
  return {
    r: clamp(Math.round(Number(rgb[1])), 0, 255),
    g: clamp(Math.round(Number(rgb[2])), 0, 255),
    b: clamp(Math.round(Number(rgb[3])), 0, 255),
  };
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function asFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const kickBeaconEffectDefinition = {
  ctor: KickBeaconEffect,
  icon: '!',
  label: { en: 'Kick Beacon', ru: 'Маяк кика' },
  audioBias: { bassBoost: 1.7, trebleBoost: 0.35, speed: 0.9 },
  stateful: true,
  params: {
    source: {
      type: 'select',
      label: { en: 'Analysis Source', ru: 'Источник анализа' },
      default: 'realtime',
      options: [
        { value: 'realtime', label: { en: 'Realtime', ru: 'Realtime' } },
        { value: 'meyda', label: { en: 'Meyda', ru: 'Meyda' } },
        { value: 'essentia', label: { en: 'Essentia', ru: 'Essentia' } },
      ],
    },
    floorLift: {
      type: 'number',
      label: { en: 'Floor Height', ru: 'Высота пола' },
      default: 0.5,
      min: 0,
      max: 1.2,
      step: 0.01,
    },
    punch: {
      type: 'number',
      label: { en: 'Punch', ru: 'Удар' },
      default: 1,
      min: 0.4,
      max: 2,
      step: 0.01,
    },
    rippleSpread: {
      type: 'number',
      label: { en: 'Ripple Spread', ru: 'Разлёт волн' },
      default: 0.32,
      min: 0.16,
      max: 0.7,
      step: 0.01,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 1,
      min: 0.2,
      max: 2,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
