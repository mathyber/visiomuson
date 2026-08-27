import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const EXPLOSION_DURATION = 0.5;
const TAIL_SEGMENTS = 3;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * A ring of glowing particles blasting outward from center with trailing tails and a pulsating
 * flash, re-triggered on every crossing hit. Originally an AI-generated custom effect, promoted
 * to a regular registered effect.
 */
export class RadialBlastEffect extends BaseEffect {
  readonly name = 'Radial Blast';

  private elapsedSec = 0;
  private explosionStartTime: number | null = null;
  private crossingActive = false;
  private stateAdvancedInTick = false;

  private advanceState(data: AudioData, params: EffectParams): void {
    this.elapsedSec += data.deltaTime;

    const { active: crossingActive } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);
    this.crossingActive = crossingActive;
    if (this.explosionStartTime === null || crossingActive) {
      this.explosionStartTime = this.elapsedSec;
    }
  }

  override tick(data: AudioData, _width: number, _height: number, _palette: string[], params: EffectParams = {}): void {
    this.advanceState(data, params);
    this.stateAdvancedInTick = true;
  }

  override getState(): EffectState {
    return { elapsedSec: this.elapsedSec, explosionStartTime: this.explosionStartTime, crossingActive: this.crossingActive };
  }

  override setState(state: EffectState): void {
    this.elapsedSec = typeof state.elapsedSec === 'number' ? state.elapsedSec : 0;
    this.explosionStartTime = typeof state.explosionStartTime === 'number' ? state.explosionStartTime : null;
    this.crossingActive = typeof state.crossingActive === 'boolean' ? state.crossingActive : false;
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
    if (!this.stateAdvancedInTick) this.advanceState(data, params);
    this.stateAdvancedInTick = false;

    const time = this.elapsedSec;
    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const cx = width / 2;
    const cy = height / 2;
    const baseRadius = Math.min(width, height) / 50;

    const onset = clamp01(data.onsetStrength);
    const bass = clamp01(data.bass);
    const treble = clamp01(data.treble);

    const count = Math.max(1, Math.round(numParam(params, 'particleCount', 60)));
    const progress = clamp01((time - (this.explosionStartTime ?? time)) / EXPLOSION_DURATION);

    ctx.setLineDash([]);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 2 * Math.PI;
      const velocity = (5 + 15 * bass) * (1 - progress);
      const dist = velocity * progress * 60;

      const x = cx + Math.cos(angle) * dist;
      const y = cy + Math.sin(angle) * dist;

      const size = baseRadius * (0.5 + treble * 1.5) * (1 - progress);
      const baseColor = color(i);

      const grad = ctx.createRadialGradient(x, y, 0, x, y, size * 3);
      grad.addColorStop(0, baseColor);
      grad.addColorStop(0.5, baseColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, size * 3, 0, 2 * Math.PI);
      ctx.fill();

      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 2 * Math.PI);
      ctx.fill();

      ctx.strokeStyle = baseColor;
      ctx.lineWidth = size / 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const tailLength = size * 8 * (1 - progress);
      for (let s = 0; s < TAIL_SEGMENTS; s++) {
        const segAngle = angle + (s - 1) * 0.1 * Math.sin(time * 10 + i);
        const segDistStart = dist - (s * tailLength) / 3;
        const segDistEnd = dist - ((s + 1) * tailLength) / 3;
        ctx.moveTo(cx + Math.cos(segAngle) * segDistStart, cy + Math.sin(segAngle) * segDistStart);
        ctx.lineTo(cx + Math.cos(segAngle) * segDistEnd, cy + Math.sin(segAngle) * segDistEnd);
      }
      ctx.stroke();
    }

    if (this.crossingActive) {
      const glowRadius = baseRadius * 20 * (1 + onset * 3);
      const glowAlpha = 0.5 + 0.5 * Math.sin(time * 40);
      const glowGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowRadius);
      glowGrad.addColorStop(0, color(0));
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowGrad;
      ctx.globalAlpha = glowAlpha * (1 - progress);
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

export const radialBlastEffectDefinition = {
  ctor: RadialBlastEffect,
  icon: '✲',
  label: { en: 'Radial Blast', ru: 'Радиальный взрыв' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.05, speed: 1.0 },
  params: {
    particleCount: {
      type: 'number',
      label: { en: 'Particle Count', ru: 'Кол-во частиц' },
      default: 60,
      min: 30,
      max: 220,
      step: 1,
    },
  },
} satisfies EffectDefinition;
