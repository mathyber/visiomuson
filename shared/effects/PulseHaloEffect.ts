import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const SEGMENT_COUNT = 160;
const TWO_PI = Math.PI * 2;

type Ripple = {
  phase: number;
  strength: number;
  width: number;
};

type Point = {
  x: number;
  y: number;
};

type Rgb = {
  r: number;
  g: number;
  b: number;
};

type ResolvedParams = {
  diskSize: number;
  haloHeight: number;
  earLift: number;
  glowStrength: number;
  colorSplit: number;
};

export class PulseHaloEffect extends BaseEffect {
  readonly name = 'Pulse Halo';

  private contour: number[] = Array.from({ length: SEGMENT_COUNT }, () => 0);
  private spikes: number[] = Array.from({ length: SEGMENT_COUNT }, () => 0);
  private ripples: Ripple[] = [];
  private rotation = 0;
  private beatFlash = 0;
  private previousKick = 0;

  tick(
    data: AudioData,
    _width: number,
    _height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    this.advanceState(data, params);
  }

  getState(): EffectState {
    return {
      contour: Array.from(this.contour),
      spikes: Array.from(this.spikes),
      ripples: this.ripples.map((ripple) => ({ ...ripple })),
      rotation: this.rotation,
      beatFlash: this.beatFlash,
      previousKick: this.previousKick,
    };
  }

  setState(state: EffectState): void {
    const incomingContour = state.contour;
    if (Array.isArray(incomingContour) && incomingContour.length > 0) {
      this.contour = Array.from({ length: SEGMENT_COUNT }, (_, index) => {
        const sourceIndex = Math.floor((index / SEGMENT_COUNT) * incomingContour.length);
        const incoming = incomingContour[sourceIndex];
        return clamp01(typeof incoming === 'number' ? incoming : 0);
      });
    }

    const incomingSpikes = state.spikes;
    if (Array.isArray(incomingSpikes) && incomingSpikes.length > 0) {
      this.spikes = Array.from({ length: SEGMENT_COUNT }, (_, index) => {
        const sourceIndex = Math.floor((index / SEGMENT_COUNT) * incomingSpikes.length);
        const incoming = incomingSpikes[sourceIndex];
        return clamp01(typeof incoming === 'number' ? incoming : 0);
      });
    }

    const incomingRipples = state.ripples;
    if (Array.isArray(incomingRipples)) {
      this.ripples = incomingRipples.flatMap((ripple) => {
        if (!ripple || typeof ripple !== 'object') return [];
        const phase = typeof ripple.phase === 'number' ? clamp01(ripple.phase) : 0;
        const strength = typeof ripple.strength === 'number' ? clamp(ripple.strength, 0, 1.2) : 0;
        const width = typeof ripple.width === 'number' ? clamp(ripple.width, 0.05, 1) : 0.15;
        if (strength <= 0.01 || phase >= 1) return [];
        return [{ phase, strength, width }];
      });
    }

    if (typeof state.rotation === 'number') {
      this.rotation = state.rotation;
    }
    if (typeof state.beatFlash === 'number') {
      this.beatFlash = clamp(state.beatFlash, 0, 2);
    }
    if (typeof state.previousKick === 'number') {
      this.previousKick = clamp01(state.previousKick);
    }
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.advanceState(data, params);

    const settings = resolveParams(params);
    const minDim = Math.min(width, height);
    const cx = width / 2;
    const cy = height / 2;
    const energy = clamp01(data.energySmoothed);
    const bass = clamp01(data.bass);
    const beatGlow = clamp01(this.beatFlash);

    const baseRadius = minDim * settings.diskSize;
    const shellThickness = minDim * (0.028 + settings.glowStrength * 0.008 + energy * 0.012);
    const haloAmplitude = minDim * (0.04 + settings.haloHeight * 0.18);

    const leftColor = brighten(getPaletteColor(palette, 0, '#2ad7ff'), 0.18);
    const rightColor = brighten(getPaletteColor(palette, 1, '#ff3ad8'), 0.18);
    const bottomColor = brighten(getPaletteColor(palette, 2, '#4b7cff'), 0.14);

    const haloPoints: Point[] = [];
    let maxRadius = baseRadius + shellThickness;
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const angle = -Math.PI / 2 + (i / SEGMENT_COUNT) * TWO_PI;
      const radius = baseRadius + shellThickness + (this.contour[i] + this.spikes[i] * 0.24) * haloAmplitude;
      maxRadius = Math.max(maxRadius, radius);
      haloPoints.push({
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      });
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const sideGlowRadius = baseRadius * (0.9 + settings.colorSplit * 0.22 + bass * 0.35);
    this.drawSoftGlow(
      ctx,
      cx - baseRadius * 1.08,
      cy + baseRadius * 0.16,
      sideGlowRadius,
      leftColor,
      0.16 + settings.colorSplit * 0.16 + bass * 0.08,
    );
    this.drawSoftGlow(
      ctx,
      cx + baseRadius * 1.08,
      cy + baseRadius * 0.16,
      sideGlowRadius,
      rightColor,
      0.16 + settings.colorSplit * 0.16 + bass * 0.08,
    );
    this.drawSoftGlow(
      ctx,
      cx,
      cy + baseRadius * 1.04,
      baseRadius * (0.84 + settings.colorSplit * 0.18 + energy * 0.4),
      bottomColor,
      0.14 + settings.colorSplit * 0.12 + energy * 0.08,
    );

    for (let i = 0; i < this.ripples.length; i++) {
      const ripple = this.ripples[i];
      const radius = baseRadius * 1.04 + ripple.phase * minDim * 0.38;
      const alpha = ripple.strength * Math.pow(1 - ripple.phase, 1.35) * (0.18 + settings.glowStrength * 0.08);
      const lineWidth = minDim * (0.0025 + ripple.width * 0.008) * (1 - ripple.phase * 0.5);
      const color = i % 2 === 0 ? leftColor : rightColor;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TWO_PI);
      ctx.strokeStyle = withAlpha(color, alpha);
      ctx.lineWidth = lineWidth;
      ctx.shadowColor = withAlpha(color, alpha * 0.9);
      ctx.shadowBlur = baseRadius * (0.12 + settings.glowStrength * 0.18);
      ctx.stroke();
    }

    const haloGradient = ctx.createRadialGradient(cx, cy, baseRadius * 0.8, cx, cy, maxRadius * 1.08);
    haloGradient.addColorStop(0, withAlpha('#ffffff', 0));
    haloGradient.addColorStop(0.55, withAlpha('#ffffff', 0.06 + energy * 0.05));
    haloGradient.addColorStop(0.82, withAlpha('#ffffff', 0.54 + settings.glowStrength * 0.06 + beatGlow * 0.08));
    haloGradient.addColorStop(1, withAlpha('#ffffff', 0.18 + beatGlow * 0.04));

    ctx.beginPath();
    traceSharpPath(ctx, haloPoints);
    ctx.fillStyle = haloGradient;
    ctx.shadowColor = withAlpha('#ffffff', 0.9);
    ctx.shadowBlur = baseRadius * (0.16 + settings.glowStrength * 0.28 + energy * 0.14);
    ctx.fill();

    const edgeGradient = ctx.createLinearGradient(cx - maxRadius, cy, cx + maxRadius, cy);
    edgeGradient.addColorStop(0, withAlpha(leftColor, settings.colorSplit * 0.82));
    edgeGradient.addColorStop(0.22, withAlpha(brighten(leftColor, 0.4), 0.94));
    edgeGradient.addColorStop(0.5, withAlpha('#ffffff', 0.98));
    edgeGradient.addColorStop(0.78, withAlpha(brighten(rightColor, 0.4), 0.94));
    edgeGradient.addColorStop(1, withAlpha(rightColor, settings.colorSplit * 0.82));

    ctx.beginPath();
    traceSharpPath(ctx, haloPoints);
    ctx.strokeStyle = edgeGradient;
    ctx.lineWidth = minDim * (0.0052 + settings.glowStrength * 0.0025 + energy * 0.0035);
    ctx.shadowColor = withAlpha(bottomColor, 0.62);
    ctx.shadowBlur = baseRadius * (0.08 + settings.glowStrength * 0.12);
    ctx.stroke();

    ctx.beginPath();
    traceSharpPath(ctx, haloPoints);
    ctx.strokeStyle = withAlpha('#ffffff', 0.82 + beatGlow * 0.08);
    ctx.lineWidth = minDim * (0.0022 + settings.glowStrength * 0.0014);
    ctx.shadowColor = withAlpha('#ffffff', 0.75);
    ctx.shadowBlur = baseRadius * 0.05;
    ctx.stroke();

    ctx.lineCap = 'round';
    for (let i = 0; i < SEGMENT_COUNT; i += 2) {
      const angle = -Math.PI / 2 + (i / SEGMENT_COUNT) * TWO_PI;
      const sideBand =
        angularGaussian(angle, 0, 0.34) +
        angularGaussian(angle, Math.PI, 0.34);
      const bottomBand = angularGaussian(angle, Math.PI / 2, 0.62);
      const earBand =
        angularGaussian(angle, -Math.PI / 2 - 0.56, 0.22) +
        angularGaussian(angle, -Math.PI / 2 + 0.56, 0.22);
      const sector = Math.max(sideBand * 0.45, bottomBand, earBand * 1.1);
      const spikeValue = this.spikes[i] * sector;
      if (spikeValue < 0.045) continue;

      const innerRadius = baseRadius + shellThickness + this.contour[i] * haloAmplitude;
      const outerRadius = innerRadius + haloAmplitude * (0.12 + spikeValue * 0.92);
      const x1 = cx + Math.cos(angle) * innerRadius;
      const y1 = cy + Math.sin(angle) * innerRadius;
      const x2 = cx + Math.cos(angle) * outerRadius;
      const y2 = cy + Math.sin(angle) * outerRadius;
      const color = Math.cos(angle) < -0.08 ? leftColor : Math.cos(angle) > 0.08 ? rightColor : bottomColor;
      const needle = ctx.createLinearGradient(x1, y1, x2, y2);
      needle.addColorStop(0, withAlpha('#ffffff', 0.88));
      needle.addColorStop(1, withAlpha(color, 0.55 + spikeValue * 0.28));

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = needle;
      ctx.lineWidth = minDim * (0.0016 + spikeValue * 0.0032);
      ctx.shadowColor = withAlpha(color, 0.5 + spikeValue * 0.25);
      ctx.shadowBlur = baseRadius * (0.03 + spikeValue * 0.09);
      ctx.stroke();
    }

    ctx.restore();

    const diskGradient = ctx.createRadialGradient(
      cx - baseRadius * 0.26,
      cy - baseRadius * 0.3,
      baseRadius * 0.08,
      cx,
      cy,
      baseRadius * 1.05,
    );
    diskGradient.addColorStop(0, '#363b49');
    diskGradient.addColorStop(0.45, '#232734');
    diskGradient.addColorStop(1, '#0e1118');

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius, 0, TWO_PI);
    ctx.fillStyle = diskGradient;
    ctx.fill();

    const rimGradient = ctx.createLinearGradient(
      cx - baseRadius,
      cy - baseRadius,
      cx + baseRadius,
      cy + baseRadius,
    );
    rimGradient.addColorStop(0, withAlpha(brighten(leftColor, 0.55), 0.16 + settings.colorSplit * 0.08));
    rimGradient.addColorStop(0.5, withAlpha('#ffffff', 0.22 + beatGlow * 0.08));
    rimGradient.addColorStop(1, withAlpha(brighten(rightColor, 0.45), 0.14 + settings.colorSplit * 0.08));

    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius, 0, TWO_PI);
    ctx.strokeStyle = rimGradient;
    ctx.lineWidth = minDim * 0.004;
    ctx.stroke();

    const innerGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * 0.95);
    innerGlow.addColorStop(0, withAlpha('#ffffff', 0.05 + beatGlow * 0.03));
    innerGlow.addColorStop(1, withAlpha('#ffffff', 0));
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.96, 0, TWO_PI);
    ctx.fillStyle = innerGlow;
    ctx.fill();
    ctx.restore();
  }

  private advanceState(data: AudioData, params: EffectParams): void {
    const settings = resolveParams(params);
    const energy = clamp01(data.energySmoothed);
    const bass = clamp01(data.bass);
    const mid = clamp01(data.mid);
    const presence = clamp01(data.presence);
    const air = clamp01(data.air);
    const flux = clamp01(data.spectralFlux);
    const onset = clamp01(data.onsetStrength);
    const kick = clamp01(data.kick * 0.7 + data.subBass * 0.3);
    const frameScale = clamp((data.deltaTime || 1 / 60) * 60, 0.5, 2.5);

    this.rotation += frameScale * (0.008 + energy * 0.024 + air * 0.01);
    if (data.isBeat) {
      this.beatFlash = Math.max(this.beatFlash, 0.78 + clamp01(data.beatStrength) * 0.55);
    } else {
      this.beatFlash = Math.max(0, this.beatFlash - frameScale * (0.05 + energy * 0.015));
    }

    const kickRise = kick > this.previousKick + 0.16 && kick > 0.32;
    const transientHit = onset > 0.56 && flux > 0.28;
    if ((data.isBeat || kickRise || transientHit) && this.ripples.length < 6) {
      this.ripples.push({
        phase: 0,
        strength: clamp(0.42 + kick * 0.35 + clamp01(data.beatStrength) * 0.25 + onset * 0.18, 0.35, 1),
        width: clamp(0.16 + flux * 0.42 + bass * 0.18, 0.12, 0.8),
      });
    }
    this.previousKick = kick;

    const rippleSpeed = frameScale * (0.028 + bass * 0.01 + settings.glowStrength * 0.004);
    this.ripples = this.ripples
      .map((ripple) => ({
        phase: ripple.phase + rippleSpeed * (0.9 + ripple.strength * 0.4),
        strength: Math.max(0, ripple.strength - frameScale * 0.012),
        width: ripple.width,
      }))
      .filter((ripple) => ripple.phase < 1 && ripple.strength > 0.03);

    const smoothing = clamp(0.2 * frameScale + flux * 0.24 + onset * 0.16 + energy * 0.04, 0.14, 0.62);
    const spikeDecay = clamp(0.16 * frameScale + 0.12 + bass * 0.03, 0.14, 0.42);
    const freqLength = Math.max(1, data.frequencies.length);
    const waveLength = Math.max(1, data.waveform.length);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const angle = -Math.PI / 2 + (i / SEGMENT_COUNT) * TWO_PI;
      const turn = i / SEGMENT_COUNT;
      const mirroredTurn = turn <= 0.5 ? turn * 2 : (1 - turn) * 2;
      const freqIndex = Math.min(freqLength - 1, Math.floor(Math.pow(mirroredTurn, 1.25) * (freqLength - 1)));
      const waveIndex = Math.min(waveLength - 1, Math.floor(Math.pow(mirroredTurn, 1.05) * (waveLength - 1)));
      const rawFreq = clamp01(data.frequencies[freqIndex] ?? 0);
      const rawWave = Math.abs(data.waveform[waveIndex] ?? 0);
      const prevRawFreq = clamp01(data.frequencies[Math.max(0, freqIndex - 1)] ?? 0);
      const nextRawFreq = clamp01(data.frequencies[Math.min(freqLength - 1, freqIndex + 1)] ?? 0);
      const freqValue = Math.pow(rawFreq, 0.82);
      const freqNeedle = Math.pow(rawFreq, 1.9);
      const waveValue = Math.pow(rawWave, 0.72);
      const waveNeedle = Math.pow(rawWave, 1.55);
      const freqEdge = Math.pow(Math.abs(nextRawFreq - prevRawFreq), 0.8);

      const earBand =
        angularGaussian(angle, -Math.PI / 2 - 0.56, 0.22) +
        angularGaussian(angle, -Math.PI / 2 + 0.56, 0.22);
      const sideBand =
        angularGaussian(angle, 0, 0.34) +
        angularGaussian(angle, Math.PI, 0.34);
      const bottomBand = angularGaussian(angle, Math.PI / 2, 0.62);
      const topBand = angularGaussian(angle, -Math.PI / 2, 0.42);

      const harmonicLarge = 0.5 + 0.5 * Math.sin(angle * 2 + this.rotation * 0.7);
      const harmonicMid = 0.5 + 0.5 * Math.sin(angle * 5 - this.rotation * 1.35);
      const harmonicFine = 0.5 + 0.5 * Math.sin(angle * 9 + this.rotation * 2.1);
      const harshFine = 0.5 + 0.5 * Math.sin(angle * 18 - this.rotation * 3.4);
      const transientMask = Math.max(bottomBand, earBand * 1.08, sideBand * 0.72);

      let target =
        energy * 0.1 +
        freqValue * (0.08 + bottomBand * 0.24 + sideBand * 0.17) +
        waveValue * (0.03 + bottomBand * 0.16 + earBand * 0.06) +
        harmonicLarge * (0.012 + mid * 0.06) +
        harmonicMid * (0.02 + presence * 0.1) +
        harmonicFine * bottomBand * (0.02 + air * 0.11) +
        harshFine * transientMask * (0.012 + flux * 0.08 + onset * 0.06) +
        sideBand * bass * 0.16 +
        freqEdge * transientMask * (0.05 + flux * 0.17) +
        earBand * settings.earLift * (0.14 + kick * 0.28 + this.beatFlash * 0.12) +
        topBand * (0.02 + onset * 0.06);

      target = clamp01(target);
      this.contour[i] += (target - this.contour[i]) * smoothing;

      const spikeExcite = clamp01(
        freqNeedle * transientMask * (0.3 + flux * 0.36 + onset * 0.24) +
        waveNeedle * bottomBand * (0.12 + bass * 0.22) +
        freqEdge * (0.14 + onset * 0.28) +
        (data.isBeat ? transientMask * (0.12 + kick * 0.18) : 0),
      );
      this.spikes[i] = Math.max(this.spikes[i] - spikeDecay, spikeExcite);
    }
  }

  private drawSoftGlow(
    ctx: Ctx2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha: number,
  ): void {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, withAlpha(color, alpha));
    gradient.addColorStop(0.45, withAlpha(color, alpha * 0.45));
    gradient.addColorStop(1, withAlpha(color, 0));

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TWO_PI);
    ctx.fillStyle = gradient;
    ctx.fill();
  }
}

function resolveParams(params: EffectParams): ResolvedParams {
  return {
    diskSize: clamp(readParamNumber(params, 'diskSize', 22), 12, 35) / 100,
    haloHeight: clamp(readParamNumber(params, 'haloHeight', 24), 4, 45) / 100,
    earLift: clamp(readParamNumber(params, 'earLift', 1.15), 0, 2.5),
    glowStrength: clamp(readParamNumber(params, 'glowStrength', 1), 0.2, 2.5),
    colorSplit: clamp(readParamNumber(params, 'colorSplit', 1), 0, 2),
  };
}

function readParamNumber(params: EffectParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' ? value : fallback;
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  const value = palette[index];
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function angularGaussian(angle: number, center: number, spread: number): number {
  const delta = Math.atan2(Math.sin(angle - center), Math.cos(angle - center));
  return Math.exp(-(delta * delta) / (2 * spread * spread));
}

function traceSharpPath(ctx: Ctx2D, points: Point[]): void {
  if (points.length < 2) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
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

  const rgb = /^rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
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

export const pulseHaloEffectDefinition = {
  ctor: PulseHaloEffect,
  icon: '◉',
  label: { en: 'Pulse Halo', ru: 'Пульс-хало' },
  audioBias: { bassBoost: 1.3, trebleBoost: 0.95, speed: 0.8 },
  stateful: true,
  params: {
    diskSize: {
      type: 'number',
      label: { en: 'Disk Size', ru: 'Размер круга' },
      default: 22,
      min: 12,
      max: 35,
      step: 1,
    },
    haloHeight: {
      type: 'number',
      label: { en: 'Halo Height', ru: 'Высота короны' },
      default: 24,
      min: 4,
      max: 45,
      step: 1,
    },
    earLift: {
      type: 'number',
      label: { en: 'Ear Lift', ru: 'Сила верхних пиков' },
      default: 1.15,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    glowStrength: {
      type: 'number',
      label: { en: 'Glow Strength', ru: 'Сила свечения' },
      default: 1,
      min: 0.2,
      max: 2.5,
      step: 0.1,
    },
    colorSplit: {
      type: 'number',
      label: { en: 'Color Split', ru: 'Боковой цвет' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
