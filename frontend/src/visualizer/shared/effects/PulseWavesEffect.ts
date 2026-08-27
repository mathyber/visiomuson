import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { toRgba } from '../renderUtils.js';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Bright horizontal waveform ripples bouncing rhythmically across the frame, with thicker glowing
 * rings radiating outward behind them. Originally an AI-generated custom effect, promoted to a
 * regular registered effect.
 *
 * Color fix vs. the AI original: the background rings were hardcoded to `rgba(255,40,40,...)` /
 * `rgba(255,60,60,...)`, ignoring the layer's palette entirely — a user picking any non-red
 * palette would still get red rings. Rings now derive their color from `palette[1]` (falling back
 * to the waveform's own color) via `toRgba`, same as every other palette-driven glow in this
 * codebase.
 */
export class PulseWavesEffect extends BaseEffect {
  readonly name = 'Pulse Waves';

  private elapsedSec = 0;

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

    const centerX = width / 2;
    const centerY = height / 2;
    const energy = typeof data.energy === 'number' ? data.energy : 0;

    const baseRed = palette[0] || '#ff2200';
    const ringColor = palette[1] || baseRed;

    const showRings = typeof params.showRings === 'boolean' ? params.showRings : true;
    const waveCount = Math.max(1, Math.round(numParam(params, 'waveCount', 40)));
    const ringCount = Math.max(1, Math.round(numParam(params, 'ringCount', 7)));
    const maxRadius = Math.min(centerX, centerY) * 0.9;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalAlpha = 1;
    if (showRings) {
      for (let i = 0; i < ringCount; i++) {
        const progress = ((i + time * 5) % ringCount) / ringCount;
        const radius = progress * maxRadius;
        const flicker = Math.sin(time * 20 + i * 1.7) * 0.5 + 0.5;
        const glowIntensity = lerp(0.3, 1, flicker);
        const alpha = lerp(0.15, 0.5, easeInOut(1 - progress)) * glowIntensity * energy;
        const lineWidth = lerp(6, 20, easeInOut(1 - progress)) * glowIntensity;

        ctx.beginPath();
        ctx.strokeStyle = toRgba(ringColor, alpha);
        ctx.lineWidth = lineWidth;
        ctx.shadowColor = toRgba(ringColor, alpha * 0.9);
        ctx.shadowBlur = lineWidth * 2;
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.shadowBlur = 0;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = baseRed;
    const waveform = data.waveform;
    const waveLength = width / waveCount;
    for (let w = 0; w < waveCount; w++) {
      const xStart = w * waveLength;
      ctx.beginPath();
      const rippleSpeed = 30;
      const ripplePhase = (time * rippleSpeed + w * 1.5) % (Math.PI * 2);
      for (let px = 0; px <= waveLength; px++) {
        const x = xStart + px;
        const normX = px / waveLength;
        const audioIndex = Math.floor(normX * waveform.length);
        const audioVal = waveform[audioIndex] || 0;
        const peakFactor = Math.pow(Math.abs(Math.sin(ripplePhase + normX * Math.PI * 4)), 3) * energy * 3;
        const baseY = centerY + Math.sin(ripplePhase * 3 + normX * Math.PI * 8) * 10 * energy;
        const y = baseY - audioVal * peakFactor * height * 0.3;
        if (px === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const pulseWavesEffectDefinition = {
  ctor: PulseWavesEffect,
  icon: '〰',
  label: { en: 'Pulse Waves', ru: 'Пульсирующие волны' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 0.9, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#ff2200', '#ff5c3c'],
  params: {
    showRings: {
      type: 'boolean',
      label: { en: 'Background Rings', ru: 'Фоновые кольца' },
      default: true,
    },
    ringCount: {
      type: 'number',
      label: { en: 'Number of Rings', ru: 'Кол-во колец' },
      default: 7,
      min: 3,
      max: 15,
      step: 1,
      visibleWhen: { field: 'showRings', equals: true },
    },
    waveCount: {
      type: 'number',
      label: { en: 'Number of Waves', ru: 'Кол-во волн' },
      default: 40,
      min: 10,
      max: 60,
      step: 1,
    },
  },
} satisfies EffectDefinition;
