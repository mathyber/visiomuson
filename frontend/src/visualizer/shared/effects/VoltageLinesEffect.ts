import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Thick flickering vertical bars like electrical current, with sharp glowing points shooting
 * short sparks horizontally across the frame. Originally an AI-generated custom effect, promoted
 * to a regular registered effect.
 */
export class VoltageLinesEffect extends BaseEffect {
  readonly name = 'Voltage Lines';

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

    const lineColor = palette[0] ?? '#ff1a1a';

    const bass = clamp01(data.bass);
    const energy = clamp01(data.energy);

    const showSparks = typeof params.showSparks === 'boolean' ? params.showSparks : true;
    const lineCount = Math.max(1, Math.round(numParam(params, 'lineCount', 100)));
    const sparkCount = Math.max(1, Math.round(numParam(params, 'sparkCount', 50)));
    const maxLineWidth = numParam(params, 'maxLineWidth', 8);
    const sparkLength = numParam(params, 'sparkLength', 60);
    const flickerSpeed = numParam(params, 'flickerSpeed', 25);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = lineColor;

    for (let i = 0; i < lineCount; i++) {
      const x = (width / lineCount) * i + (width / lineCount) / 2;
      const flicker = 0.5 + 0.5 * Math.sin(time * flickerSpeed * (0.5 + (i % 7) / 7) + i * 13);
      const pulse = 0.3 + 0.7 * Math.pow(Math.sin(time * 30 + i * 2), 2);
      const alpha = Math.min(1, flicker * pulse * (0.5 + bass));
      const lineWidth = maxLineWidth * alpha;
      const lineHeight = height * (0.4 + 0.6 * energy * flicker);

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = lineWidth;
      ctx.shadowBlur = 15 * alpha;
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.moveTo(x, height / 2 - lineHeight / 2);
      ctx.lineTo(x, height / 2 + lineHeight / 2);
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    if (showSparks) {
      for (let i = 0; i < sparkCount; i++) {
        const baseY = (height / sparkCount) * i + (height / sparkCount) / 2;
        const flicker = 0.4 + 0.6 * Math.sin(time * flickerSpeed * (1 + (i % 5) / 5) + i * 17);
        const sparkAlpha = Math.min(1, flicker * (0.3 + 0.7 * bass));
        const sparkXStart = (width + sparkLength) * ((time * 3 + i / sparkCount) % 1) - sparkLength;
        const sparkXEnd = sparkXStart + sparkLength * 0.3 * (0.5 + 0.5 * Math.sin(time * 40 + i * 9));

        ctx.strokeStyle = lineColor;
        ctx.globalAlpha = sparkAlpha;
        ctx.lineWidth = 2 + 2 * sparkAlpha;
        ctx.shadowColor = lineColor;
        ctx.shadowBlur = 20 * sparkAlpha;

        ctx.beginPath();
        ctx.moveTo(sparkXStart, baseY);
        ctx.lineTo(sparkXEnd, baseY);
        ctx.stroke();

        ctx.fillStyle = lineColor;
        ctx.shadowBlur = 30 * sparkAlpha;
        ctx.beginPath();
        ctx.ellipse(sparkXEnd, baseY, 3 + 4 * sparkAlpha, 1.5 + 2 * sparkAlpha, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

export const voltageLinesEffectDefinition = {
  ctor: VoltageLinesEffect,
  icon: '⚡',
  label: { en: 'Voltage Lines', ru: 'Линии напряжения' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.25, trebleBoost: 0.8, speed: 1.1 },
  defaultPalette: ['#ff1a1a'],
  params: {
    lineCount: {
      type: 'number',
      label: { en: 'Vertical Line Count', ru: 'Кол-во линий' },
      default: 100,
      min: 20,
      max: 150,
      step: 1,
    },
    maxLineWidth: {
      type: 'number',
      label: { en: 'Max Line Width', ru: 'Макс. толщина линий' },
      default: 8,
      min: 1,
      max: 15,
      step: 0.5,
    },
    showSparks: {
      type: 'boolean',
      label: { en: 'Flying Sparks', ru: 'Летающие искры' },
      default: true,
    },
    sparkCount: {
      type: 'number',
      label: { en: 'Spark Count', ru: 'Кол-во искр' },
      default: 50,
      min: 10,
      max: 100,
      step: 1,
      visibleWhen: { field: 'showSparks', equals: true },
    },
    sparkLength: {
      type: 'number',
      label: { en: 'Spark Length (px)', ru: 'Длина искры (px)' },
      default: 60,
      min: 10,
      max: 150,
      step: 1,
      visibleWhen: { field: 'showSparks', equals: true },
    },
    flickerSpeed: {
      type: 'number',
      label: { en: 'Flicker Speed', ru: 'Скорость мерцания' },
      default: 25,
      min: 5,
      max: 60,
      step: 1,
    },
  },
} satisfies EffectDefinition;
