import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { toRgba } from '../renderUtils.js';

const DEFAULT_BAR_DENSITY = 10;
const DEFAULT_CORNER_RADIUS = 3;
const GAP_RATIO = 0.18;
const MIN_BARS = 56;
const MAX_BARS = 180;

export class TestSpectrumKick extends BaseEffect {
  readonly name = 'Spectrum Pulse';

  private barValue: number[] = [];
  private peakValue: number[] = [];
  private bandFloor: number[] = [];
  private bandCeil: number[] = [];
  private workBands: number[] = [];
  private macroPulse = 0;

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const barDensity = typeof params.barDensity === 'number' ? params.barDensity : DEFAULT_BAR_DENSITY;
    const punch = typeof params.punch === 'number' ? params.punch : 0.65;
    const body = typeof params.body === 'number' ? params.body : 0.4;
    const cornerRadius = typeof params.cornerRadius === 'number' ? params.cornerRadius : DEFAULT_CORNER_RADIUS;
    const mirrorBars = typeof params.mirrorBars === 'boolean' ? params.mirrorBars : false;

    const barCount = Math.max(MIN_BARS, Math.min(MAX_BARS, Math.round(width / barDensity)));
    this.ensureState(barCount);

    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    this.updateGlobalState(data, dt);
    this.computeBands(data, barCount, dt, body, punch);

    const totalWidth = width / barCount;
    const barWidth = totalWidth * (1 - GAP_RATIO);
    const gap = totalWidth * GAP_RATIO;

    const c0 = palette[0] ?? '#ff8a00';
    const c1 = palette[1] ?? c0;
    const c2 = palette[2] ?? c1;

    for (let i = 0; i < barCount; i++) {
      const xNorm = i / Math.max(1, barCount - 1);
      const base = this.workBands[i];
      const macroBoost = this.macroPulse * (0.012 + base * 0.02);
      const target = clamp01(base * 0.72 + macroBoost);
      const value = this.followBar(i, target, dt, xNorm);
      const peak = this.followPeak(i, value, dt);

      if (value <= 0.002 && peak <= 0.004) continue;

      const x = i * totalWidth + gap * 0.5;
      const t = Math.pow(xNorm, 0.82);
      const glowColor = this.interpolateColor([c0, c1, c2], Math.min(1, t * 0.92 + 0.04));
      const glowAlpha = 0.09 + value * 0.18;

      if (mirrorBars) {
        const halfH = height * 0.45;
        const barHeight = value * halfH;
        const centerY = height * 0.5;
        if (barHeight > 0.5) {
          ctx.fillStyle = toRgba(glowColor, glowAlpha);
          this.roundedRect(ctx, x - barWidth * 0.18, centerY - barHeight, barWidth * 1.36, barHeight, cornerRadius + 1);
          ctx.fill();
          this.roundedRectBottom(ctx, x - barWidth * 0.18, centerY, barWidth * 1.36, barHeight, cornerRadius + 1);
          ctx.fill();

          const upGradient = ctx.createLinearGradient(x, centerY, x, centerY - barHeight);
          upGradient.addColorStop(0, toRgba(c0, 0.72));
          upGradient.addColorStop(0.6, toRgba(c1, 0.95));
          upGradient.addColorStop(1, toRgba(c2, 1));
          ctx.fillStyle = upGradient;
          this.roundedRect(ctx, x, centerY - barHeight, barWidth, barHeight, cornerRadius);
          ctx.fill();

          const downGradient = ctx.createLinearGradient(x, centerY, x, centerY + barHeight);
          downGradient.addColorStop(0, toRgba(c0, 0.72));
          downGradient.addColorStop(0.6, toRgba(c1, 0.95));
          downGradient.addColorStop(1, toRgba(c2, 1));
          ctx.fillStyle = downGradient;
          this.roundedRectBottom(ctx, x, centerY, barWidth, barHeight, cornerRadius);
          ctx.fill();
        }

        this.drawPeakCaps(ctx, x, barWidth, centerY, peak * halfH, glowColor, true);
      } else {
        const barHeight = value * height * 0.9;
        if (barHeight > 0.5) {
          const y = height - barHeight;

          ctx.fillStyle = toRgba(glowColor, glowAlpha);
          this.roundedRect(ctx, x - barWidth * 0.18, y, barWidth * 1.36, barHeight, cornerRadius + 1);
          ctx.fill();

          const gradient = ctx.createLinearGradient(x, height, x, y);
          gradient.addColorStop(0, toRgba(c0, 0.75));
          gradient.addColorStop(0.58, toRgba(c1, 0.95));
          gradient.addColorStop(1, toRgba(c2, 1));
          ctx.fillStyle = gradient;
          this.roundedRect(ctx, x, y, barWidth, barHeight, cornerRadius);
          ctx.fill();
        }

        this.drawPeakCaps(ctx, x, barWidth, height, peak * height * 0.9, glowColor, false);
      }
    }
  }

  getState(): EffectState {
    return {
      barValue: [...this.barValue],
      peakValue: [...this.peakValue],
      bandFloor: [...this.bandFloor],
      bandCeil: [...this.bandCeil],
      macroPulse: this.macroPulse,
    };
  }

  setState(state: EffectState): void {
    this.barValue = Array.isArray(state.barValue) ? state.barValue.map(asFinite) : [];
    this.peakValue = Array.isArray(state.peakValue) ? state.peakValue.map(asFinite) : [];
    this.bandFloor = Array.isArray(state.bandFloor) ? state.bandFloor.map(asFinite) : [];
    this.bandCeil = Array.isArray(state.bandCeil) ? state.bandCeil.map(asFinite) : [];
    this.macroPulse = asFinite(state.macroPulse);
  }

  private ensureState(barCount: number): void {
    resizeArray(this.barValue, barCount, 0);
    resizeArray(this.peakValue, barCount, 0);
    resizeArray(this.bandFloor, barCount, 0);
    resizeArray(this.bandCeil, barCount, 0.18);
    resizeArray(this.workBands, barCount, 0);
  }

  private updateGlobalState(data: AudioData, dt: number): void {
    const macroTarget = clamp01(
      data.energySmoothed * 0.18 +
      data.feltImpact * 0.6 +
      data.feltHitStrength * 0.45 +
      data.onsetStrength * 0.15,
    );
    const macroAttack = 1 - Math.exp(-dt / 0.025);
    const macroRelease = 1 - Math.exp(-dt / 0.14);
    this.macroPulse = macroTarget > this.macroPulse
      ? this.macroPulse + (macroTarget - this.macroPulse) * macroAttack
      : this.macroPulse + (macroTarget - this.macroPulse) * macroRelease;
  }

  private computeBands(data: AudioData, barCount: number, dt: number, body: number, punch: number): void {
    const frequencies = data.frequencies;
    const kick = clamp01(data.kick);
    const subBass = clamp01(data.subBass);
    const onset = clamp01(data.onsetStrength);
    const feltImpact = clamp01(data.feltImpact);
    const feltHit = clamp01(data.feltHitStrength);
    const beatBoost = data.isBeat ? 1 : 0;

    for (let i = 0; i < barCount; i++) {
      const xNorm = i / Math.max(1, barCount - 1);
      const raw = this.sampleLogBand(frequencies, i, barCount);
      const gateThreshold = 0.014 + xNorm * 0.02;
      const gated = raw <= gateThreshold ? raw * 0.05 : raw;

      const baseline = this.bandFloor[i];
      const baselineRise = 1 - Math.exp(-dt / (1.2 + xNorm * 0.5));
      const baselineFall = 1 - Math.exp(-dt / 0.28);
      const baselineNext = gated > baseline
        ? baseline + (gated - baseline) * baselineRise
        : baseline + (gated - baseline) * baselineFall;
      this.bandFloor[i] = baselineNext;

      const transient = Math.max(0, gated - baselineNext);
      const transientPeak = this.bandCeil[i];
      const transientPeakAttack = 1 - Math.exp(-dt / 0.02);
      const transientPeakRelease = 1 - Math.exp(-dt / 0.22);
      const transientPeakTarget = Math.max(transient, 0.035);
      this.bandCeil[i] = transientPeakTarget > transientPeak
        ? transientPeak + (transientPeakTarget - transientPeak) * transientPeakAttack
        : transientPeak + (transientPeakTarget - transientPeak) * transientPeakRelease;

      const transientNorm = clamp01(transient / Math.max(0.035, this.bandCeil[i]));
      const bodyNorm = clamp01((gated - baselineNext * 0.55) / Math.max(0.08, 0.26 - xNorm * 0.08));

      const transientShaped = Math.pow(transientNorm, 0.72);
      const bodyShaped = Math.pow(bodyNorm, 1.34);

      const lowTilt = clamp01(1 - xNorm / 0.34);
      const subZone = clamp01(1 - xNorm / 0.18);
      const kickZone = bell(xNorm, 0.12, 0.055);
      const bodyZone = bell(xNorm, 0.19, 0.09);
      const lowMidZone = bell(xNorm, 0.31, 0.11);
      const midZone = clamp01((xNorm - 0.34) / 0.16) * (1 - clamp01((xNorm - 0.72) / 0.2));
      const kickAssist = lowTilt * (
        kick * 0.65 +
        subBass * 0.35 +
        feltImpact * 0.55 +
        feltHit * 0.6 +
        onset * 0.18 +
        beatBoost * 0.1
      );
      const transientWeight = clamp01(
        (0.62 + punch * 0.42) +
        lowTilt * (0.2 + kickAssist * 0.26) +
        kickZone * (0.28 + kick * 0.18 + feltHit * 0.14),
      );
      const bodyWeight = clamp01(
        (0.18 + body * 0.34) *
        (xNorm < 0.24 ? 1 : 1 - (xNorm - 0.24) * 0.78),
      );
      const highSuppression = 1 - clamp01((xNorm - 0.38) / 0.62) * 0.84;
      const localExcite = 1 + lowTilt * kickAssist * 0.55;
      const lowTransientGate = clamp01(
        transientNorm * (1.35 + subZone * 0.45) +
        feltHit * 0.75 +
        onset * 0.2,
      );
      const subBodyPenalty = subZone * clamp01((bodyNorm - transientNorm * 0.58) * 2.1);
      const subSuppression = 1 - subZone * (0.72 + (1 - transientNorm) * 0.18);
      const kickPresenceBoost = 1 + kickZone * (0.75 + kick * 0.55 + feltImpact * 0.24);
      const bodyPresenceBoost = 1 + bodyZone * (0.18 + body * 0.16);
      const lowMidSuppression = 1 - lowMidZone * (0.28 + bodyNorm * 0.18 + (1 - transientNorm) * 0.16);
      const midSuppression = 1 - midZone * (0.52 + (1 - transientNorm) * 0.14);
      const shapeWeight = subSuppression * kickPresenceBoost * bodyPresenceBoost * lowMidSuppression * midSuppression;
      const bodyContribution = bodyShaped * bodyWeight * (1 - subZone * 0.86) * lowTransientGate;
      const target = clamp01(
        (transientShaped * transientWeight + bodyContribution) *
        highSuppression *
        shapeWeight *
        localExcite -
        subBodyPenalty * 0.45,
      );
      this.workBands[i] = target;
    }

    this.spatialSmooth(barCount);
  }

  private sampleLogBand(frequencies: Float32Array, index: number, barCount: number): number {
    if (frequencies.length <= 2) return 0;

    const minBin = 1;
    const maxBin = Math.max(minBin + 1, frequencies.length - 1);
    const ratio = maxBin / minBin;
    const start = Math.floor(minBin * Math.pow(ratio, index / barCount));
    const end = Math.max(start + 1, Math.floor(minBin * Math.pow(ratio, (index + 1) / barCount)));

    let sum = 0;
    let max = 0;
    let count = 0;
    for (let b = start; b < end && b < frequencies.length; b++) {
      const v = clamp01(frequencies[b]);
      sum += v;
      if (v > max) max = v;
      count += 1;
    }
    if (count === 0) return 0;

    const avg = sum / count;
    return clamp01(avg * 0.78 + max * 0.22);
  }

  private spatialSmooth(barCount: number): void {
    if (barCount < 3) return;
    const prev = [...this.workBands];
    for (let i = 1; i < barCount - 1; i++) {
      this.workBands[i] = clamp01(prev[i - 1] * 0.12 + prev[i] * 0.76 + prev[i + 1] * 0.12);
    }
  }

  private followBar(index: number, target: number, dt: number, xNorm: number): number {
    const current = this.barValue[index];
    const releaseMs = 0.055 + xNorm * 0.03;
    const attack = 1 - Math.exp(-dt / 0.01);
    const release = 1 - Math.exp(-dt / releaseMs);
    const next = target > current
      ? current + (target - current) * attack
      : current + (target - current) * release;
    this.barValue[index] = next;
    return next;
  }

  private followPeak(index: number, value: number, dt: number): number {
    const current = this.peakValue[index];
    const hold = value > current ? value : current * Math.exp(-dt / 0.2);
    this.peakValue[index] = hold;
    return hold;
  }

  private drawPeakCaps(
    ctx: Ctx2D,
    x: number,
    barWidth: number,
    anchorY: number,
    peakHeight: number,
    color: string,
    mirrored: boolean,
  ): void {
    if (peakHeight <= 1.5) return;

    const capH = Math.max(2, Math.min(5, peakHeight * 0.08));
    const capW = barWidth * 0.92;

    if (mirrored) {
      ctx.fillStyle = toRgba(color, 0.95);
      this.roundedRect(ctx, x + (barWidth - capW) * 0.5, anchorY - peakHeight - capH * 0.5, capW, capH, capH * 0.45);
      ctx.fill();
      this.roundedRectBottom(ctx, x + (barWidth - capW) * 0.5, anchorY + peakHeight - capH * 0.5, capW, capH, capH * 0.45);
      ctx.fill();
      return;
    }

    ctx.fillStyle = toRgba(color, 0.95);
    this.roundedRect(
      ctx,
      x + (barWidth - capW) * 0.5,
      anchorY - peakHeight - capH * 0.5,
      capW,
      capH,
      capH * 0.45,
    );
    ctx.fill();
  }

  private roundedRectBottom(
    ctx: Ctx2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y);
    ctx.closePath();
  }

  private roundedRect(
    ctx: Ctx2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const scaled = t * (palette.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;

    const c1 = this.hexToRgb(palette[Math.min(idx, palette.length - 1)]);
    const c2 = this.hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);

    const r = Math.round(c1.r + (c2.r - c1.r) * frac);
    const g = Math.round(c1.g + (c2.g - c1.g) * frac);
    const b = Math.round(c1.b + (c2.b - c1.b) * frac);

    return `rgb(${r},${g},${b})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16),
    };
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function bell(x: number, center: number, width: number): number {
  const w = Math.max(1e-4, width);
  const d = (x - center) / w;
  return Math.exp(-0.5 * d * d);
}

function resizeArray(arr: number[], size: number, fillValue: number): void {
  while (arr.length < size) arr.push(fillValue);
  if (arr.length > size) arr.length = size;
}

function asFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const testSpectrumKickEffectDefinition = {
  ctor: TestSpectrumKick,
  icon: '▆',
  label: { en: 'Spectrum Pulse', ru: 'Пульсирующий спектр' },
  audioBias: { bassBoost: 1.15, trebleBoost: 0.72, speed: 1.0 },
  stateful: true,
  params: {
    barDensity: {
      type: 'number',
      label: { en: 'Bar density', ru: 'Плотность столбцов' },
      default: 10,
      min: 4,
      max: 28,
      step: 1,
    },
    punch: {
      type: 'number',
      label: { en: 'Low-end punch', ru: 'Панч низких' },
      default: 0.65,
      min: 0,
      max: 1.6,
      step: 0.01,
    },
    body: {
      type: 'number',
      label: { en: 'Body', ru: 'Плотность' },
      default: 0.4,
      min: 0,
      max: 1.2,
      step: 0.01,
    },
    mirrorBars: {
      type: 'boolean',
      label: { en: 'Mirror bars', ru: 'Зеркало' },
      default: false,
    },
    cornerRadius: {
      type: 'number',
      label: { en: 'Corner radius', ru: 'Скругление' },
      default: 3,
      min: 0,
      max: 20,
      step: 1,
    },
  },
} satisfies EffectDefinition;
