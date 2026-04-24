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
  useOctaveBands: boolean;
};

type SpectrumStats = {
  meanLevel: number;
  lowLevel: number;
  highLevel: number;
  peakLevel: number;
  flux: number;
  excite: number;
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
  private impactFlash = 0;
  private prevImpact = 0;
  private hitCooldown = 0;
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
      impactFlash: this.impactFlash,
      prevImpact: this.prevImpact,
      hitCooldown: this.hitCooldown,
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
    if (typeof state.impactFlash === 'number') {
      this.impactFlash = clamp(state.impactFlash, 0, 2);
    }
    if (typeof state.beatFlash === 'number') {
      this.impactFlash = clamp(state.beatFlash, 0, 2);
    }
    if (typeof state.prevImpact === 'number') {
      this.prevImpact = clamp01(state.prevImpact);
    }
    if (typeof state.previousKick === 'number') {
      this.prevImpact = clamp01(state.previousKick);
    }
    if (typeof state.hitCooldown === 'number') {
      this.hitCooldown = Math.max(0, state.hitCooldown);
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
    const spectrumStats = analyzeSpectrum(data, settings);
    const energy = spectrumStats.meanLevel;
    const bass = spectrumStats.lowLevel;
    const impact = spectrumStats.excite;
    const hitStrength = clamp01(Math.max(0, impact - this.prevImpact) * 2.2 + spectrumStats.flux * 0.45);
    const resolvedPalette = normalizePalette(palette);
    const minDim = Math.min(width, height);
    const cx = width / 2;
    const cy = height / 2;
    const impactGlow = clamp01(this.impactFlash);
    const accentIndex = Math.floor(Math.abs(this.rotation) * 1.35);

    const baseRadius = minDim * settings.diskSize * (1 + energy * 0.06 + bass * 0.03 + impactGlow * 0.025);
    const shellThickness = minDim * (0.024 + settings.glowStrength * 0.006 + energy * 0.01);
    const haloAmplitude = minDim * (0.05 + settings.haloHeight * 0.22 + energy * 0.025 + impactGlow * 0.04);

    const leftColor = brighten(getPaletteColor(resolvedPalette, 0, '#ffffff'), 0.18);
    const rightColor = brighten(getPaletteColor(resolvedPalette, 1, leftColor), 0.18);
    const bottomColor = brighten(getPaletteColor(resolvedPalette, 2, rightColor), 0.14);
    const highlightColor = brighten(getPaletteColor(resolvedPalette, accentIndex, bottomColor), 0.34);

    const contourBoost = 1.02 + energy * 0.12 + impactGlow * 0.18;
    const spikeBoost = 0.16 + impactGlow * 0.62 + impact * 0.18;
    let maxRadius = baseRadius + shellThickness;
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const segment = SEGMENTS[i];
      const travelWave = 0.5 + 0.5 * Math.sin(segment.angle * 2 - this.rotation * 0.8);
      const motionLift = travelWave * (0.003 + energy * 0.006 + impactGlow * 0.006);
      const crownLift =
        segment.spikeSector *
        this.spikes[i] *
        (0.18 + impactGlow * 0.72 + hitStrength * 0.26);
      const radius =
        baseRadius +
        shellThickness +
        ((this.contour[i] + motionLift) * contourBoost + crownLift * spikeBoost) * haloAmplitude;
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
      0.14 + settings.colorSplit * 0.12 + energy * 0.08 + impactGlow * 0.06,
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
    haloGradient.addColorStop(0.82, withAlpha(highlightColor, 0.42 + settings.glowStrength * 0.08 + impactGlow * 0.18));
    haloGradient.addColorStop(1, withAlpha(bottomColor, 0.14 + impactGlow * 0.12));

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
    ctx.strokeStyle = withAlpha(highlightColor, 0.72 + impactGlow * 0.18);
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
      const outerRadius = innerRadius + haloAmplitude * (0.16 + spikeValue * (0.68 + impactGlow * 0.34));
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
    rimGradient.addColorStop(0.5, withAlpha(highlightColor, 0.26 + impactGlow * 0.2));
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
    innerGlow.addColorStop(0.75, withAlpha(highlightColor, 0.08 + impactGlow * 0.12));
    innerGlow.addColorStop(1, withAlpha(highlightColor, 0));
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 1.01, 0, TWO_PI);
    ctx.fillStyle = innerGlow;
    ctx.fill();

    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.setLineDash([
      baseRadius * (0.22 + energy * 0.06 + impactGlow * 0.1),
      baseRadius * 4.2,
    ]);
    ctx.lineDashOffset = -this.rotation * baseRadius * 1.65;
    ctx.arc(cx, cy, baseRadius * 0.988, 0, TWO_PI);
    ctx.strokeStyle = withAlpha(highlightColor, 0.88);
    ctx.lineWidth = minDim * (0.003 + impactGlow * 0.0022);
    ctx.shadowColor = withAlpha(highlightColor, 0.74);
    ctx.shadowBlur = baseRadius * (0.06 + settings.glowStrength * 0.06);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    ctx.restore();
  }

  private advanceState(data: AudioData, params: EffectParams): void {
    const settings = resolveParams(params);
    const spectrum = getSpectrumSource(data, settings);
    const spectrumStats = analyzeSpectrum(data, settings);
    const energy = spectrumStats.meanLevel;
    const bass = spectrumStats.lowLevel;
    const air = spectrumStats.highLevel;
    const flux = spectrumStats.flux;
    const impact = spectrumStats.excite;
    const hitStrength = clamp01(Math.max(0, impact - this.prevImpact) * 2.2 + flux * 0.45);
    const frameScale = clamp((data.deltaTime || 1 / 60) * 60, 0.5, 2.5);
    const cooldownStep = 1 / Math.max(1, 0.18 * 60);
    const spectrumCrest = clamp01((spectrumStats.peakLevel - energy) * 1.8);

    this.rotation += frameScale * (0.003 + energy * 0.006 + impact * 0.014 + air * 0.002);
    this.hitCooldown = Math.max(0, this.hitCooldown - frameScale * cooldownStep);

    const isHit = this.hitCooldown <= 0 && (hitStrength > 0.22 || flux > 0.26);
    if (isHit) {
      this.impactFlash = Math.max(this.impactFlash, 0.68 + impact * 0.45 + hitStrength * 0.85);
      this.hitCooldown = 1;
    } else {
      this.impactFlash = Math.max(0, this.impactFlash - frameScale * (0.085 + energy * 0.015));
    }

    if (isHit && this.ripples.length < 4) {
      this.ripples.push({
        phase: 0,
        strength: clamp(0.46 + impact * 0.22 + hitStrength * 0.52, 0.4, 1),
        width: clamp(0.16 + hitStrength * 0.18 + flux * 0.18, 0.12, 0.55),
      });
    }
    this.prevImpact = impact;

    const rippleSpeed = frameScale * (0.055 + impact * 0.02 + settings.glowStrength * 0.006);
    this.ripples = this.ripples
      .map((ripple) => ({
        phase: ripple.phase + rippleSpeed * (0.9 + ripple.strength * 0.4),
        strength: Math.max(0, ripple.strength - frameScale * 0.02),
        width: ripple.width,
      }))
      .filter((ripple) => ripple.phase < 1 && ripple.strength > 0.03);

    const attack = clamp(0.24 + impact * 0.54 + flux * 0.16, 0.24, 0.86);
    const release = clamp(0.08 + energy * 0.08, 0.08, 0.22);
    const spikeDecay = clamp(0.2 * frameScale + 0.12 + bass * 0.04, 0.14, 0.44);
    const freqLength = Math.max(1, spectrum.length);

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const segment = SEGMENTS[i];
      const freqIndex = Math.min(freqLength - 1, Math.floor(Math.pow(segment.mirroredTurn, 1.05) * (freqLength - 1)));
      const rawFreq = clamp01(spectrum[freqIndex] ?? 0);
      const prevRawFreq = clamp01(spectrum[Math.max(0, freqIndex - 1)] ?? 0);
      const nextRawFreq = clamp01(spectrum[Math.min(freqLength - 1, freqIndex + 1)] ?? 0);
      const freqValue = Math.pow(rawFreq, 0.78);
      const freqNeedle = Math.pow(rawFreq, 2.15);
      const freqEdge = Math.pow(Math.abs(nextRawFreq - prevRawFreq), 1.08);
      const travelWave = 0.5 + 0.5 * Math.sin(segment.angle * 2 - this.rotation * 0.8);
      const toothWaveA = 0.5 + 0.5 * Math.sin(segment.angle * 10 + this.rotation * 1.4);
      const toothWaveB = 0.5 + 0.5 * Math.cos(segment.angle * 18 - this.rotation * 1.1);

      let target =
        freqValue * (0.52 + bass * 0.12) +
        freqEdge * (0.22 + flux * 0.24) +
        energy * 0.12 +
        impact * 0.18 +
        hitStrength * 0.22 +
        travelWave * (0.003 + energy * 0.005) +
        toothWaveA * freqEdge * 0.05 +
        toothWaveB * freqNeedle * 0.035 +
        segment.topBand * air * 0.028 * settings.earLift +
        segment.sideBand * spectrumCrest * 0.035;

      target = clamp01(target * (1 + this.impactFlash * 0.12));
      const blend = target > this.contour[i] ? attack : release;
      this.contour[i] += (target - this.contour[i]) * blend;

      const spikeExcite = clamp01(
        impact * segment.spikeSector * 0.24 +
        hitStrength * segment.spikeSector * 0.6 +
        freqNeedle * segment.transientMask * (0.16 + flux * 0.2) +
        freqEdge * segment.transientMask * (0.14 + impact * 0.12) +
        toothWaveA * segment.spikeSector * 0.08,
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
    useOctaveBands: typeof params.useOctaveBands === 'boolean' ? params.useOctaveBands : true,
  };
}

function readParamNumber(params: EffectParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' ? value : fallback;
}

function getSpectrumSource(data: AudioData, settings: ResolvedParams): Float32Array {
  return settings.useOctaveBands ? data.octaveBands : data.frequencies;
}

function averageRange(values: Float32Array, start: number, end: number): number {
  const clampedStart = Math.max(0, Math.min(values.length, start));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(values.length, end));
  let sum = 0;
  for (let i = clampedStart; i < clampedEnd; i++) sum += values[i];
  return sum / Math.max(1, clampedEnd - clampedStart);
}

function analyzeSpectrum(data: AudioData, settings: ResolvedParams): SpectrumStats {
  const spectrum = getSpectrumSource(data, settings);
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < spectrum.length; i++) {
    const value = clamp01(spectrum[i] ?? 0);
    sum += value;
    if (value > peak) peak = value;
  }

  const meanLevel = spectrum.length > 0 ? sum / spectrum.length : 0;
  const lowLevel = averageRange(spectrum, 0, Math.ceil(spectrum.length * 0.24));
  const highLevel = averageRange(spectrum, Math.floor(spectrum.length * 0.62), spectrum.length);
  const flux = clamp01(data.spectralFlux);
  const excite = clamp01(meanLevel * 0.38 + lowLevel * 0.34 + flux * 0.5 + Math.max(0, peak - meanLevel) * 0.26);

  return {
    meanLevel,
    lowLevel,
    highLevel,
    peakLevel: peak,
    flux,
    excite,
  };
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
  const midPoint = (a: Point, b: Point): Point => ({
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
  });

  const first = points[0];
  const second = points[1];
  const start = midPoint(first, second);
  ctx.moveTo(start.x, start.y);

  for (let i = 1; i < points.length; i++) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const mid = midPoint(current, next);
    ctx.quadraticCurveTo(current.x, current.y, mid.x, mid.y);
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
    useOctaveBands: {
      type: 'boolean',
      label: { en: 'Octave bands (musical)', ru: 'Октавные полосы' },
      default: true,
    },
    spectrumFloorCut: {
      type: 'number',
      label: { en: 'Spectrum floor cut', ru: 'Подрезка низа спектра' },
      default: 0.2,
      min: 0,
      max: 0.9,
      step: 0.05,
    },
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
