import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

export class HeartPulseEffect extends BaseEffect {
  readonly name = 'Heart Pulse';
  private clockSec = 0;
  private lastTriggerSec = -1;
  private beatProgressSec = -1;
  private beatAmp = 0;
  private impactEnvelope = 0;
  private prevImpact = 0;

  private drawPreciseHeart(c: Ctx2D, x: number, y: number, size: number): void {
    const hw = size * 1.0;
    const hh = size * 1.2;
    const notchY = y - hh * 0.2;
    const tipY = y + hh * 1.1;

    c.beginPath();
    c.moveTo(x, notchY);

    c.bezierCurveTo(
      x - hw * 0.3, y - hh * 0.55,
      x - hw * 1.0, y - hh * 0.45,
      x - hw * 1.0, y + hh * 0.1,
    );

    c.bezierCurveTo(
      x - hw * 1.0, y + hh * 0.5,
      x - hw * 0.5, y + hh * 0.85,
      x, tipY,
    );

    c.bezierCurveTo(
      x + hw * 0.5, y + hh * 0.85,
      x + hw * 1.0, y + hh * 0.5,
      x + hw * 1.0, y + hh * 0.1,
    );

    c.bezierCurveTo(
      x + hw * 1.0, y - hh * 0.45,
      x + hw * 0.3, y - hh * 0.55,
      x, notchY,
    );

    c.closePath();
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const lineWidth = typeof params.lineWidth === 'number' ? params.lineWidth : 6;
    const dashWidth = typeof params.dashWidth === 'number' ? params.dashWidth : 2;
    const glowIntensity = typeof params.glowIntensity === 'number' ? params.glowIntensity : 1;
    const minSize = typeof params.minSize === 'number' ? params.minSize : 100;

    const minDim = Math.min(width, height);
    const baseSize = Math.max(minSize, minDim * 0.16);
    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    this.clockSec += dt;

    const impact = clamp01(data.feltImpact);
    const impactRise = Math.max(0, impact - this.prevImpact);
    this.prevImpact = impact;

    const triggerSignal = impact * 0.85 + impactRise * 1.4;
    const triggerThreshold = 0.58;
    const refractorySec = 0.18;
    if (
      triggerSignal >= triggerThreshold &&
      impactRise > 0.025 &&
      (this.lastTriggerSec < 0 || this.clockSec - this.lastTriggerSec >= refractorySec)
    ) {
      this.lastTriggerSec = this.clockSec;
      this.beatProgressSec = 0;
      this.beatAmp = clamp01(impact * 0.95 + impactRise * 0.35);
    }

    const beatCycleSec = 0.34;
    let beatPulse = 0;
    if (this.beatProgressSec >= 0) {
      this.beatProgressSec += dt;
      if (this.beatProgressSec >= beatCycleSec) {
        this.beatProgressSec = -1;
      } else {
        beatPulse = heartbeatEnvelope(this.beatProgressSec / beatCycleSec) * this.beatAmp;
      }
    }

    const envAttack = 1 - Math.exp(-dt / 0.03);
    const envRelease = Math.exp(-dt / 0.2);
    if (impact >= this.impactEnvelope) {
      this.impactEnvelope += (impact - this.impactEnvelope) * envAttack;
    } else {
      this.impactEnvelope *= envRelease;
    }

    const smoothEnergy = clamp01(data.energySmoothed);
    const transientAssist = clamp01(data.kick * 0.55 + data.onsetStrength * 0.35);
    const heartDrive = clamp01(
      beatPulse * 0.92 +
      this.impactEnvelope * 0.62 +
      impactRise * 0.26 +
      transientAssist * 0.12,
    );

    const size = baseSize * (1 + heartDrive * 0.6);
    const cx = width / 2;
    const cy = height / 2 - size * 0.24 - heartDrive * minDim * 0.018;

    const mainColor = palette[0] ?? '#ff3b5c';
    const accentColor = palette[1] ?? mainColor;
    const coreLineWidth = lineWidth * (1 + heartDrive * 0.25);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (glowIntensity > 0) {
      const glow = (10 + size * 0.15 + heartDrive * 28 + smoothEnergy * 10) * glowIntensity;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = mainColor;
      ctx.shadowBlur = glow;
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = coreLineWidth;
      this.drawPreciseHeart(ctx, cx, cy, size);
      ctx.stroke();

      // Core bloom, tighter and brighter than the outer glow.
      ctx.shadowBlur = glow * 0.35;
      ctx.lineWidth = Math.max(1, coreLineWidth * 0.65);
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = coreLineWidth;
    this.drawPreciseHeart(ctx, cx, cy, size);
    ctx.stroke();

    if (beatPulse > 0.03 || this.impactEnvelope > 0.16) {
      ctx.save();
      ctx.globalAlpha = 0.2 + heartDrive * 0.45;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1, coreLineWidth * 0.35);
      this.drawPreciseHeart(ctx, cx, cy, size * (0.92 + heartDrive * 0.08));
      ctx.stroke();
      ctx.restore();
    }

    if (dashWidth > 0 && (heartDrive > 0.06 || impactRise > 0.08)) {
      const orbitGap = 12 + heartDrive * 46 + impactRise * 22;
      const dashAlpha = 0.25 + heartDrive * 0.5;

      ctx.save();
      ctx.globalAlpha = dashAlpha;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = dashWidth * (1 + heartDrive * 0.6);
      ctx.setLineDash([40, 56, 24, 72]);
      ctx.lineDashOffset = -(this.clockSec * (120 + heartDrive * 110) + smoothEnergy * 60);
      if (glowIntensity > 0) {
        ctx.shadowBlur = 14 * glowIntensity * (0.7 + heartDrive * 0.5);
        ctx.shadowColor = accentColor;
      }
      this.drawPreciseHeart(ctx, cx, cy, size + orbitGap);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function gaussianPulse(phase: number, center: number, width: number): number {
  const distance = Math.abs(phase - center);
  const sigma = Math.max(1e-4, width);
  const x = distance / sigma;
  return Math.exp(-0.5 * x * x);
}

// Two-phase heartbeat curve (lub-dub) inside one beat cycle.
function heartbeatEnvelope(phase: number): number {
  const lub = gaussianPulse(phase, 0.08, 0.045);
  const dub = gaussianPulse(phase, 0.23, 0.055);
  const relax = gaussianPulse(phase, 0.42, 0.1);
  return clamp01(lub + dub * 0.72 - relax * 0.2);
}

export const heartPulseDefinition = {
  ctor: HeartPulseEffect,
  icon: '♥',
  label: { en: 'Heart Pulse', ru: 'Пульс сердца' },
  audioBias: { bassBoost: 1.6, trebleBoost: 0.25, speed: 1.0 },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина сердца' },
      default: 6,
      min: 1,
      max: 100,
      step: 1,
    },
    dashWidth: {
      type: 'number',
      label: { en: 'Dash Width', ru: 'Толщина внешней линии' },
      default: 2,
      min: 0,
      max: 100,
      step: 1,
    },
    glowIntensity: {
      type: 'number',
      label: { en: 'Glow Strength', ru: 'Сила свечения' },
      default: 1,
      min: 0,
      max: 10,
      step: 0.1,
    },
    minSize: {
      type: 'number',
      label: { en: 'Minimum Size', ru: 'Минимальный размер' },
      default: 100,
      min: 0,
      max: 1000,
      step: 1,
    },
  },
} satisfies EffectDefinition;
