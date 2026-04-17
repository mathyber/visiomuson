import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const SEGMENT_COUNT = 128;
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

type SegmentData = {
  angle: number;
  cos: number;
  sin: number;
  mirroredTurn: number;
  sideBand: number;
  bottomBand: number;
  earBand: number;
  topBand: number;
  transientMask: number;
  spikeSector: number;
};

const SEGMENTS: SegmentData[] = Array.from({ length: SEGMENT_COUNT }, (_, index) => {
  const angle = -Math.PI / 2 + (index / SEGMENT_COUNT) * TWO_PI;
  const sideBand =
    angularGaussian(angle, 0, 0.34) +
    angularGaussian(angle, Math.PI, 0.34);
  const bottomBand = angularGaussian(angle, Math.PI / 2, 0.62);
  const earBand =
    angularGaussian(angle, -Math.PI / 2 - 0.56, 0.22) +
    angularGaussian(angle, -Math.PI / 2 + 0.56, 0.22);
  const topBand = angularGaussian(angle, -Math.PI / 2, 0.42);
  const turn = index / SEGMENT_COUNT;
  const mirroredTurn = turn <= 0.5 ? turn * 2 : (1 - turn) * 2;
  return {
    angle,
    cos: Math.cos(angle),
    sin: Math.sin(angle),
    mirroredTurn,
    sideBand,
    bottomBand,
    earBand,
    topBand,
    transientMask: Math.max(bottomBand, earBand * 1.08, sideBand * 0.72),
    spikeSector: Math.max(sideBand * 0.45, bottomBand, earBand * 1.1),
  };
});

export class PulseHaloEffect extends BaseEffect {
  readonly name = 'Pulse Halo';

  private contour: number[] = Array.from({ length: SEGMENT_COUNT }, () => 0);
  private spikes: number[] = Array.from({ length: SEGMENT_COUNT }, () => 0);
  private haloPoints: Point[] = Array.from({ length: SEGMENT_COUNT }, () => ({ x: 0, y: 0 }));
  private ripples: Ripple[] = [];
  private rotation = 0;
  private beatFlash = 0;
  private previousKick = 0;
  private stateAdvancedInTick = false;

  tick(
    data: AudioData,
    _width: number,
    _height: number,
    _palette: string[],
    params: EffectParams = {},
  ): void {
    this.advanceState(data, params);
    this.stateAdvancedInTick = true;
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
      this.advanceState(data, params);
    }
    this.stateAdvancedInTick = false;

    const settings = resolveParams(params);
    const resolvedPalette = normalizePalette(palette);
    const minDim = Math.min(width, height);
    const cx = width / 2;
    const cy = height / 2;
    const energy = clamp01(data.energySmoothed);
    const bass = clamp01(data.bass);
    const onset = clamp01(data.onsetStrength);
    const beatGlow = clamp01(this.beatFlash);
    const accentIndex = Math.floor(Math.abs(this.rotation) * 1.35);

    const baseRadius = minDim * settings.diskSize * (1 + bass * 0.018 + beatGlow * 0.014);
    const shellThickness = minDim * (0.024 + settings.glowStrength * 0.006 + energy * 0.01);
    const haloAmplitude = minDim * (0.058 + settings.haloHeight * 0.24 + energy * 0.03 + bass * 0.018);

    const leftColor = brighten(getPaletteColor(resolvedPalette, 0, '#ffffff'), 0.18);
    const rightColor = brighten(getPaletteColor(resolvedPalette, 1, leftColor), 0.18);
    const bottomColor = brighten(getPaletteColor(resolvedPalette, 2, rightColor), 0.14);
    const highlightColor = brighten(getPaletteColor(resolvedPalette, accentIndex, bottomColor), 0.34);

    const contourBoost = 1.06 + energy * 0.26 + bass * 0.22;
    const spikeBoost = 0.34 + onset * 0.22 + beatGlow * 0.08;
    let maxRadius = baseRadius + shellThickness;
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const segment = SEGMENTS[i];
      const travelWave = 0.5 + 0.5 * Math.sin(segment.angle * 4 - this.rotation * 2.5);
      const motionLift = travelWave * (0.018 + energy * 0.05 + bass * 0.042);
      const radius =
        baseRadius +
        shellThickness +
        ((this.contour[i] + motionLift) * contourBoost + this.spikes[i] * spikeBoost) * haloAmplitude;
      maxRadius = Math.max(maxRadius, radius);
      this.haloPoints[i].x = cx + segment.cos * radius;
      this.haloPoints[i].y = cy + segment.sin * radius;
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
      const color = brighten(getPaletteColor(resolvedPalette, i, highlightColor), 0.12);

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TWO_PI);
      ctx.strokeStyle = withAlpha(color, alpha);
      ctx.lineWidth = lineWidth;
      ctx.shadowColor = withAlpha(color, alpha * 0.9);
      ctx.shadowBlur = baseRadius * (0.12 + settings.glowStrength * 0.18);
      ctx.stroke();
    }

    const haloGradient = ctx.createRadialGradient(cx, cy, baseRadius * 0.8, cx, cy, maxRadius * 1.08);
    haloGradient.addColorStop(0, withAlpha(highlightColor, 0));
    haloGradient.addColorStop(0.55, withAlpha(highlightColor, 0.05 + energy * 0.05));
    haloGradient.addColorStop(0.82, withAlpha(highlightColor, 0.46 + settings.glowStrength * 0.08 + beatGlow * 0.1));
    haloGradient.addColorStop(1, withAlpha(bottomColor, 0.16 + beatGlow * 0.06));

    ctx.beginPath();
    traceSharpPath(ctx, this.haloPoints);
    ctx.fillStyle = haloGradient;
    ctx.shadowColor = withAlpha(highlightColor, 0.86);
    ctx.shadowBlur = baseRadius * (0.12 + settings.glowStrength * 0.18 + energy * 0.1);
    ctx.fill();

    const edgeGradient = ctx.createLinearGradient(cx - maxRadius, cy, cx + maxRadius, cy);
    edgeGradient.addColorStop(0, withAlpha(leftColor, settings.colorSplit * 0.82));
    edgeGradient.addColorStop(0.22, withAlpha(brighten(leftColor, 0.4), 0.94));
    edgeGradient.addColorStop(0.5, withAlpha(highlightColor, 0.96));
    edgeGradient.addColorStop(0.78, withAlpha(brighten(rightColor, 0.4), 0.94));
    edgeGradient.addColorStop(1, withAlpha(rightColor, settings.colorSplit * 0.82));

    ctx.beginPath();
    traceSharpPath(ctx, this.haloPoints);
    ctx.strokeStyle = edgeGradient;
    ctx.lineWidth = minDim * (0.0052 + settings.glowStrength * 0.0025 + energy * 0.0035);
    ctx.shadowColor = withAlpha(bottomColor, 0.62);
    ctx.shadowBlur = baseRadius * (0.08 + settings.glowStrength * 0.12);
    ctx.stroke();

    ctx.beginPath();
    traceSharpPath(ctx, this.haloPoints);
    ctx.strokeStyle = withAlpha(highlightColor, 0.76 + beatGlow * 0.1);
    ctx.lineWidth = minDim * (0.0022 + settings.glowStrength * 0.0014);
    ctx.shadowColor = withAlpha(highlightColor, 0.72);
    ctx.shadowBlur = baseRadius * 0.04;
    ctx.stroke();

    ctx.lineCap = 'round';
    for (let i = 0; i < SEGMENT_COUNT; i += 2) {
      const segment = SEGMENTS[i];
      const spikeValue = this.spikes[i] * segment.spikeSector;
      if (spikeValue < 0.06) continue;

      const innerRadius = baseRadius + shellThickness + this.contour[i] * haloAmplitude;
      const outerRadius = innerRadius + haloAmplitude * (0.12 + spikeValue * 0.92);
      const x1 = cx + segment.cos * innerRadius;
      const y1 = cy + segment.sin * innerRadius;
      const x2 = cx + segment.cos * outerRadius;
      const y2 = cy + segment.sin * outerRadius;
      const color = brighten(getPaletteColor(resolvedPalette, Math.floor(i / 2), bottomColor), 0.24);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = withAlpha(color, 0.42 + spikeValue * 0.34);
      ctx.lineWidth = minDim * (0.0016 + spikeValue * 0.0032);
      ctx.shadowColor = withAlpha(color, 0.34 + spikeValue * 0.18);
      ctx.shadowBlur = baseRadius * (0.016 + spikeValue * 0.05);
      ctx.stroke();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.965, 0, TWO_PI);
    ctx.fillStyle = '#00000000';
    ctx.fill();
    ctx.restore();

    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const rimGradient = ctx.createLinearGradient(
      cx - baseRadius,
      cy - baseRadius,
      cx + baseRadius,
      cy + baseRadius,
    );
    rimGradient.addColorStop(0, withAlpha(brighten(leftColor, 0.55), 0.16 + settings.colorSplit * 0.08));
    rimGradient.addColorStop(0.5, withAlpha(highlightColor, 0.32 + beatGlow * 0.1));
    rimGradient.addColorStop(1, withAlpha(brighten(rightColor, 0.45), 0.14 + settings.colorSplit * 0.08));

    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius, 0, TWO_PI);
    ctx.strokeStyle = rimGradient;
    ctx.lineWidth = minDim * 0.004;
    ctx.shadowColor = withAlpha(highlightColor, 0.22);
    ctx.shadowBlur = baseRadius * 0.02;
    ctx.stroke();

    const innerGlow = ctx.createRadialGradient(cx, cy, baseRadius * 0.84, cx, cy, baseRadius * 1.03);
    innerGlow.addColorStop(0, withAlpha(highlightColor, 0));
    innerGlow.addColorStop(0.75, withAlpha(highlightColor, 0.1 + beatGlow * 0.04));
    innerGlow.addColorStop(1, withAlpha(highlightColor, 0));
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 1.01, 0, TWO_PI);
    ctx.fillStyle = innerGlow;
    ctx.fill();

    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.setLineDash([
      baseRadius * (0.24 + energy * 0.08 + beatGlow * 0.04),
      baseRadius * 4.2,
    ]);
    ctx.lineDashOffset = -this.rotation * baseRadius * 1.65;
    ctx.arc(cx, cy, baseRadius * 0.988, 0, TWO_PI);
    ctx.strokeStyle = withAlpha(highlightColor, 0.88);
    ctx.lineWidth = minDim * (0.003 + beatGlow * 0.0014);
    ctx.shadowColor = withAlpha(highlightColor, 0.74);
    ctx.shadowBlur = baseRadius * (0.06 + settings.glowStrength * 0.06);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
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

    this.rotation += frameScale * (0.015 + energy * 0.038 + air * 0.02 + flux * 0.012);
    if (data.isBeat) {
      this.beatFlash = Math.max(this.beatFlash, 0.78 + clamp01(data.beatStrength) * 0.55);
    } else {
      this.beatFlash = Math.max(0, this.beatFlash - frameScale * (0.05 + energy * 0.015));
    }

    const kickRise = kick > this.previousKick + 0.16 && kick > 0.32;
    const transientHit = onset > 0.56 && flux > 0.28;
    if ((data.isBeat || kickRise || transientHit) && this.ripples.length < 5) {
      this.ripples.push({
        phase: 0,
        strength: clamp(0.42 + kick * 0.35 + clamp01(data.beatStrength) * 0.25 + onset * 0.18, 0.35, 1),
        width: clamp(0.16 + flux * 0.42 + bass * 0.18, 0.12, 0.8),
      });
    }
    this.previousKick = kick;

    const rippleSpeed = frameScale * (0.04 + bass * 0.014 + settings.glowStrength * 0.006);
    this.ripples = this.ripples
      .map((ripple) => ({
        phase: ripple.phase + rippleSpeed * (0.9 + ripple.strength * 0.4),
        strength: Math.max(0, ripple.strength - frameScale * 0.012),
        width: ripple.width,
      }))
      .filter((ripple) => ripple.phase < 1 && ripple.strength > 0.03);

    const smoothing = clamp(0.24 * frameScale + flux * 0.28 + onset * 0.18 + energy * 0.08, 0.18, 0.74);
    const spikeDecay = clamp(0.2 * frameScale + 0.12 + bass * 0.04, 0.15, 0.46);
    const freqLength = Math.max(1, data.frequencies.length);
    const waveLength = Math.max(1, data.waveform.length);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const segment = SEGMENTS[i];
      const freqIndex = Math.min(freqLength - 1, Math.floor(Math.pow(segment.mirroredTurn, 1.25) * (freqLength - 1)));
      const waveIndex = Math.min(waveLength - 1, Math.floor(Math.pow(segment.mirroredTurn, 1.05) * (waveLength - 1)));
      const rawFreq = clamp01(data.frequencies[freqIndex] ?? 0);
      const rawWave = Math.abs(data.waveform[waveIndex] ?? 0);
      const prevRawFreq = clamp01(data.frequencies[Math.max(0, freqIndex - 1)] ?? 0);
      const nextRawFreq = clamp01(data.frequencies[Math.min(freqLength - 1, freqIndex + 1)] ?? 0);
      const freqValue = Math.pow(rawFreq, 0.74);
      const freqNeedle = Math.pow(rawFreq, 1.7);
      const waveValue = Math.pow(rawWave, 0.62);
      const waveNeedle = Math.pow(rawWave, 1.4);
      const freqEdge = Math.pow(Math.abs(nextRawFreq - prevRawFreq), 0.8);

      const harmonicLarge = 0.5 + 0.5 * Math.sin(segment.angle * 2.2 + this.rotation * 0.95);
      const harmonicMid = 0.5 + 0.5 * Math.sin(segment.angle * 5.4 - this.rotation * 1.7);
      const harmonicFine = 0.5 + 0.5 * Math.sin(segment.angle * 9.5 + this.rotation * 2.45);
      const harshFine = 0.5 + 0.5 * Math.sin(segment.angle * 18 - this.rotation * 3.8);
      const travelWave = 0.5 + 0.5 * Math.sin(segment.angle * 3.1 - this.rotation * 2.3);
      const driftWave = 0.5 + 0.5 * Math.cos(segment.angle * 6.8 + this.rotation * 1.8);

      let target =
        energy * 0.12 +
        freqValue * (0.11 + segment.bottomBand * 0.3 + segment.sideBand * 0.22) +
        waveValue * (0.05 + segment.bottomBand * 0.18 + segment.earBand * 0.1) +
        harmonicLarge * (0.02 + mid * 0.08) +
        harmonicMid * (0.03 + presence * 0.12) +
        harmonicFine * segment.bottomBand * (0.03 + air * 0.12) +
        harshFine * segment.transientMask * (0.018 + flux * 0.1 + onset * 0.08) +
        travelWave * (0.03 + energy * 0.08 + bass * 0.06) +
        driftWave * segment.transientMask * (0.02 + onset * 0.08) +
        segment.sideBand * bass * 0.2 +
        freqEdge * segment.transientMask * (0.08 + flux * 0.2) +
        segment.earBand * settings.earLift * (0.18 + kick * 0.34 + this.beatFlash * 0.16) +
        segment.topBand * (0.03 + onset * 0.08);

      target = clamp01(target * (1.06 + bass * 0.18 + energy * 0.1));
      this.contour[i] += (target - this.contour[i]) * smoothing;

      const spikeExcite = clamp01(
        freqNeedle * segment.transientMask * (0.36 + flux * 0.42 + onset * 0.3) +
        waveNeedle * segment.bottomBand * (0.18 + bass * 0.24) +
        freqEdge * (0.2 + onset * 0.32) +
        travelWave * segment.transientMask * (0.06 + flux * 0.08) +
        (data.isBeat ? segment.transientMask * (0.18 + kick * 0.22) : 0),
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

function normalizePalette(palette: string[]): string[] {
  return palette.filter((value) => typeof value === 'string' && value.trim().length > 0);
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const resolvedIndex = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[resolvedIndex];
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
