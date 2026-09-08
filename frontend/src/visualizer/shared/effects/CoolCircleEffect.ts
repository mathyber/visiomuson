import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D, Gradient } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getPaletteColor(palette: string[], paletteLength: number, i: number): string {
  return palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';
}

// Shared empty array for the common case (no crossingSources set) so `draw()` doesn't allocate a
// fresh `[]` every frame just to immediately discard it.
const EMPTY_SOURCES: number[] = [];

// Ring gradient bounding boxes track `outerRadius`, which is audio-reactive and so changes by a
// tiny amount almost every frame — recreating a CanvasGradient (+ 3 addColorStop calls) per ring
// per frame is otherwise unavoidable. Snapping the radius to a coarse grid (~0.4% of `base`, a
// couple of px at 1080p — imperceptible) turns most frames into a cache hit instead.
const RING_GRADIENT_QUANT = 0.004;

const PARTICLE_COUNT = 150;
// Per-particle factors that never change frame to frame — precomputed once instead of on every
// draw call (the sin() in particleYFactor in particular is otherwise 150 wasted trig calls/frame).
const PARTICLE_BASE_ANGLE = new Float64Array(PARTICLE_COUNT);
const PARTICLE_TIME_FACTOR = new Float64Array(PARTICLE_COUNT);
const PARTICLE_ORBIT_BASE = new Float64Array(PARTICLE_COUNT);
const PARTICLE_Y_FACTOR = new Float64Array(PARTICLE_COUNT);
for (let i = 0; i < PARTICLE_COUNT; i++) {
  PARTICLE_BASE_ANGLE[i] = i * 2.399963;
  PARTICLE_TIME_FACTOR[i] = 0.25 + (i % 7) * 0.025;
  PARTICLE_ORBIT_BASE[i] = 0.72 + (i % 11) * 0.045;
  PARTICLE_Y_FACTOR[i] = 0.72 + 0.22 * Math.sin(i * 0.37);
}

type ResolvedParams = {
  rings: number;
  points: number;
  rotationSpeed: number;
};

function resolveParams(params: EffectParams): ResolvedParams {
  const ringCount = params.ringCount;
  const detail = params.detail;
  const rotationSpeed = params.rotationSpeed;
  return {
    rings: Math.max(3, Math.floor(typeof ringCount === 'number' ? ringCount : 12)),
    points: Math.max(24, Math.floor(typeof detail === 'number' ? detail : 72)),
    rotationSpeed: typeof rotationSpeed === 'number' ? rotationSpeed : 1,
  };
}

/**
 * Concentric waveform-distorted rings with radial spokes, an orbiting particle field, and a
 * glowing pulsing core. Originally an AI-generated custom effect ("крутой круг"), promoted to a
 * regular registered effect.
 */
export class CoolCircleEffect extends BaseEffect {
  readonly name = 'Cool Circle';

  private elapsedSec = 0;

  // Reused across frames so grouping particles by color doesn't allocate 3 fresh 150-length
  // arrays every draw call.
  private particlePx = new Float64Array(PARTICLE_COUNT);
  private particlePy = new Float64Array(PARTICLE_COUNT);
  private particleSize = new Float64Array(PARTICLE_COUNT);

  // Ring-vertex angle/cos/sin only depend on `points`, not on audio data or time — cached and
  // only rebuilt when the `detail` param actually changes, instead of every ring on every frame.
  private cachedPointsCount = -1;
  private ringAngle = new Float64Array(0);
  private ringCos = new Float64Array(0);
  private ringSin = new Float64Array(0);
  private ringSample = new Float64Array(0);

  private ensureRingBuffers(points: number): void {
    if (this.cachedPointsCount === points) return;
    const size = points + 1;
    const angle = new Float64Array(size);
    const cos = new Float64Array(size);
    const sin = new Float64Array(size);
    for (let p = 0; p < size; p++) {
      const a = (p / points) * Math.PI * 2;
      angle[p] = a;
      cos[p] = Math.cos(a);
      sin[p] = Math.sin(a);
    }
    this.ringAngle = angle;
    this.ringCos = cos;
    this.ringSin = sin;
    this.ringSample = new Float64Array(size);
    this.cachedPointsCount = points;
  }

  // `particle % octaveBands.length` only changes if octaveBands.length itself changes (it doesn't,
  // in practice — always 30 — but derive it from the real array rather than hardcoding 30).
  private cachedParticleOctaveLen = -1;
  private particleOctaveIndex = new Int32Array(0);

  private ensureParticleOctaveIndex(octaveLen: number): void {
    if (this.cachedParticleOctaveLen === octaveLen) return;
    const idx = new Int32Array(PARTICLE_COUNT);
    if (octaveLen > 0) {
      for (let i = 0; i < PARTICLE_COUNT; i++) idx[i] = i % octaveLen;
    }
    this.particleOctaveIndex = idx;
    this.cachedParticleOctaveLen = octaveLen;
  }

  // `(spoke * 17) % frequencies.length` for spoke in [0, points) step 2 — same idea, keyed on both
  // `points` (detail param) and the frequencies array length.
  private cachedSpokePoints = -1;
  private cachedSpokeFreqLen = -1;
  private spokeFreqIndex = new Int32Array(0);

  private ensureSpokeFreqIndex(points: number, freqLen: number): void {
    if (this.cachedSpokePoints === points && this.cachedSpokeFreqLen === freqLen) return;
    const idx = new Int32Array(points);
    if (freqLen > 0) {
      for (let spoke = 0; spoke < points; spoke += 2) {
        idx[spoke] = (spoke * 17) % freqLen;
      }
    }
    this.spokeFreqIndex = idx;
    this.cachedSpokePoints = points;
    this.cachedSpokeFreqLen = freqLen;
  }

  // Reused CanvasGradient objects for the ring strokes, keyed by ring index + a quantized radius
  // bucket. Cleared whenever `base` (canvas size) or the palette reference changes, since either
  // invalidates every cached gradient's colors or coordinates.
  private ringGradientCache = new Map<string, Gradient>();
  private ringGradientBase = -1;
  private ringGradientPalette: string[] | null = null;

  private getRingGradient(
    ctx: Ctx2D,
    r: number,
    radius: number,
    base: number,
    palette: string[],
    paletteLength: number,
  ): Gradient {
    if (base !== this.ringGradientBase || palette !== this.ringGradientPalette) {
      this.ringGradientCache.clear();
      this.ringGradientBase = base;
      this.ringGradientPalette = palette;
    }
    const step = base * RING_GRADIENT_QUANT;
    const bucket = Math.round(radius / step);
    const key = `${r}_${bucket}`;
    const cached = this.ringGradientCache.get(key);
    if (cached) return cached;

    const bucketedRadius = bucket * step;
    const gradient = ctx.createLinearGradient(-bucketedRadius, -bucketedRadius, bucketedRadius, bucketedRadius);
    gradient.addColorStop(0, getPaletteColor(palette, paletteLength, r));
    gradient.addColorStop(0.5, getPaletteColor(palette, paletteLength, r + 1));
    gradient.addColorStop(1, getPaletteColor(palette, paletteLength, r + 2));
    this.ringGradientCache.set(key, gradient);
    return gradient;
  }

  override tick(data: AudioData): void {
    this.elapsedSec += data.deltaTime;
  }

  override getState(): EffectState {
    return { elapsedSec: this.elapsedSec };
  }

  override setState(state: EffectState): void {
    this.elapsedSec = typeof state.elapsedSec === 'number' ? state.elapsedSec : 0;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.elapsedSec += data.deltaTime;
    const time = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);

    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const base = Math.min(width, height);
    const energy = clamp01(data.energy);
    const bass = clamp01(data.bass);
    const treble = clamp01(data.treble);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? EMPTY_SOURCES,
    );
    const pulse = crossingActive ? 1 : crossingLevel;
    const { rings, points, rotationSpeed } = resolveParams(params);

    const outerRadius = base * (0.27 + energy * 0.09 + pulse * 0.035);
    const wave = data.waveform;
    const octaveBands = data.octaveBands;
    const frequencies = data.frequencies;

    const aura = ctx.createRadialGradient(centerX, centerY, base * 0.025, centerX, centerY, base * 0.57);
    aura.addColorStop(0, getPaletteColor(palette, paletteLength, 0));
    aura.addColorStop(0.2, getPaletteColor(palette, paletteLength, 1));
    aura.addColorStop(0.56, getPaletteColor(palette, paletteLength, 2));
    aura.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.save();
    ctx.globalAlpha = 0.12 + energy * 0.16 + pulse * 0.12;
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(centerX, centerY);
    ctx.rotate(time * rotationSpeed * 0.16);
    ctx.shadowBlur = base * 0.018;
    ctx.shadowColor = getPaletteColor(palette, paletteLength, 1);

    this.ensureRingBuffers(points);
    const ringAngle = this.ringAngle;
    const ringCos = this.ringCos;
    const ringSin = this.ringSin;
    const ringSample = this.ringSample;
    const sampleCount = ringSample.length;
    for (let p = 0; p < sampleCount; p++) {
      ringSample[p] = wave.length > 0 ? wave[Math.floor((p / points) * (wave.length - 1))] || 0 : 0;
    }

    for (let r = 0; r < rings; r++) {
      const ringRatio = (r + 1) / rings;
      const radius = outerRadius * (0.32 + ringRatio * 0.68);
      ctx.strokeStyle = this.getRingGradient(ctx, r, radius, base, palette, paletteLength);
      ctx.globalAlpha = 0.24 + ringRatio * 0.46;
      ctx.lineWidth = base * (0.0015 + (1 - ringRatio) * 0.0025);
      ctx.beginPath();
      for (let p = 0; p < sampleCount; p++) {
        const angle = ringAngle[p];
        const octave = octaveBands.length > 0 ? octaveBands[(r * 3 + p) % octaveBands.length] || 0 : 0;
        const distortion = base * (0.008 + energy * 0.018) * Math.sin(angle * (3 + (r % 5)) + time * (1.2 + r * 0.08));
        const radiusNow = radius + distortion + ringSample[p] * base * 0.045 + octave * base * 0.035;
        const x = ringCos[p] * radiusNow;
        const y = ringSin[p] * radiusNow;
        if (p === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    this.ensureSpokeFreqIndex(points, frequencies.length);
    const spokeFreqIndex = this.spokeFreqIndex;
    ctx.globalAlpha = 0.2 + energy * 0.25;
    ctx.shadowBlur = base * 0.012;
    for (let spoke = 0; spoke < points; spoke += 2) {
      const spokeAngle = (spoke / points) * Math.PI * 2 + time * rotationSpeed * 0.35;
      const spectrum = frequencies.length > 0 ? frequencies[spokeFreqIndex[spoke]] || 0 : 0;
      const inner = outerRadius * (0.2 + 0.08 * Math.sin(time * 2 + spoke));
      const reach = outerRadius * (1.12 + spectrum * 0.55 + bass * 0.22);
      ctx.strokeStyle = getPaletteColor(palette, paletteLength, spoke + 2);
      ctx.lineWidth = base * (0.0008 + spectrum * 0.0022);
      ctx.beginPath();
      ctx.moveTo(Math.cos(spokeAngle) * inner, Math.sin(spokeAngle) * inner);
      ctx.lineTo(Math.cos(spokeAngle) * reach, Math.sin(spokeAngle) * reach);
      ctx.stroke();
    }

    this.ensureParticleOctaveIndex(octaveBands.length);
    const particleOctaveIndex = this.particleOctaveIndex;
    ctx.rotate(-time * rotationSpeed * 0.4);

    // Particle color only depends on `particle % paletteLength`, and `globalCompositeOperation`
    // is 'lighter' (additive) here, so summed contributions don't depend on draw order — grouping
    // by color and firing one shadowBlur'd fill() per group instead of 150 individual ones is a
    // big win (shadowBlur is by far the most expensive part of this loop). The one real difference:
    // each particle's own alpha (`0.18 + band * 0.7`) collapses into one averaged alpha per group.
    const particlePx = this.particlePx;
    const particlePy = this.particlePy;
    const particleSize = this.particleSize;
    const groupAlphaSum = new Float64Array(paletteLength);
    const groupCount = new Int32Array(paletteLength);
    for (let particle = 0; particle < PARTICLE_COUNT; particle++) {
      const particleAngle = PARTICLE_BASE_ANGLE[particle] + time * PARTICLE_TIME_FACTOR[particle];
      const band = octaveBands.length > 0 ? octaveBands[particleOctaveIndex[particle]] || 0 : 0;
      const orbit = outerRadius * PARTICLE_ORBIT_BASE[particle] + Math.sin(time * 1.7 + particle) * base * 0.018;
      particlePx[particle] = Math.cos(particleAngle) * orbit;
      particlePy[particle] = Math.sin(particleAngle) * orbit * PARTICLE_Y_FACTOR[particle];
      particleSize[particle] = base * (0.002 + band * 0.009 + energy * 0.002);
      const group = particle % paletteLength;
      groupAlphaSum[group] += 0.18 + band * 0.7;
      groupCount[group] += 1;
    }
    for (let group = 0; group < paletteLength; group++) {
      if (groupCount[group] === 0) continue;
      ctx.globalAlpha = groupAlphaSum[group] / groupCount[group];
      ctx.fillStyle = getPaletteColor(palette, paletteLength, group);
      ctx.beginPath();
      for (let particle = group; particle < PARTICLE_COUNT; particle += paletteLength) {
        const px = particlePx[particle];
        const py = particlePy[particle];
        const size = particleSize[particle];
        ctx.moveTo(px + size, py);
        ctx.arc(px, py, size, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    ctx.globalAlpha = 0.75 + energy * 0.2;
    ctx.shadowBlur = base * (0.025 + pulse * 0.02);
    ctx.shadowColor = getPaletteColor(palette, paletteLength, 0);
    const coreGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, outerRadius * 0.28);
    coreGradient.addColorStop(0, getPaletteColor(palette, paletteLength, 3));
    coreGradient.addColorStop(0.45, getPaletteColor(palette, paletteLength, 1));
    coreGradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreGradient;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = getPaletteColor(palette, paletteLength, 0);
    ctx.lineWidth = base * (0.004 + pulse * 0.008);
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * (0.24 + energy * 0.035), 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = getPaletteColor(palette, paletteLength, 2);
    ctx.lineWidth = base * 0.0018;
    ctx.beginPath();
    ctx.arc(0, 0, outerRadius * 0.15, time * 1.5, time * 1.5 + Math.PI * (1.1 + treble));
    ctx.stroke();

    ctx.restore();
  }
}

export const coolCircleEffectDefinition = {
  ctor: CoolCircleEffect,
  icon: '⊙',
  label: { en: 'Cool Circle', ru: 'Крутой круг' },
  category: 'geometry',
  stateful: true,
  audioBias: { bassBoost: 1.05, trebleBoost: 1.05, speed: 1.0 },
  defaultPalette: ['#65F6FF', '#A66CFF', '#FF4FD8', '#FFE66D', '#18204A'],
  params: {
    ringCount: {
      type: 'number',
      label: { en: 'Rings', ru: 'Кольца' },
      default: 12,
      min: 5,
      max: 18,
      step: 1,
    },
    detail: {
      type: 'number',
      label: { en: 'Detail', ru: 'Детализация' },
      default: 72,
      min: 36,
      max: 108,
      step: 6,
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation Speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0.2,
      max: 2,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
