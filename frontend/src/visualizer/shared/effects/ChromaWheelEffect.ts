import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const SEGMENTS = 180;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * A wedge-filled disc, each of 180 slices gradient-blended into the next palette color, with a
 * 12-lobed wobble driven by treble/bass and a glowing pulsing core — more a wobbling color wheel
 * than a plain circle. Originally an AI-generated custom effect, promoted to a regular registered
 * effect.
 */
export class ChromaWheelEffect extends BaseEffect {
  readonly name = 'Chroma Wheel';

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
    _params: EffectParams = {},
  ): void {
    this.elapsedSec += data.deltaTime;
    const time = this.elapsedSec * 2;

    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const cx = width / 2;
    const cy = height / 2;
    const baseRadius = Math.min(width, height) * 0.35;

    const bassMod = clamp01(data.bass) * 0.6 + 0.4;
    const trebleMod = clamp01(data.treble) * 0.9 + 0.3;

    ctx.save();
    ctx.translate(cx, cy);

    for (let i = 0; i < SEGMENTS; i++) {
      const angle = (i / SEGMENTS) * Math.PI * 2;
      const radius = baseRadius * (0.8 + 0.4 * Math.sin(angle * 12 + time * 4) * trebleMod + bassMod * 0.3);
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);

      const nextAngle = ((i + 1) / SEGMENTS) * Math.PI * 2;
      const nextRadius = baseRadius * (0.8 + 0.4 * Math.sin(nextAngle * 12 + time * 4) * trebleMod + bassMod * 0.3);
      const x2 = nextRadius * Math.cos(nextAngle);
      const y2 = nextRadius * Math.sin(nextAngle);

      const gradient = ctx.createLinearGradient(x, y, x2, y2);
      gradient.addColorStop(0, color(i));
      gradient.addColorStop(1, color(i + 1));
      ctx.fillStyle = gradient;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }

    const innerRadius = baseRadius * 0.3 * (1 + clamp01(data.energySmoothed) * 0.8);
    ctx.beginPath();
    ctx.fillStyle = color(0);
    ctx.shadowColor = color(1);
    ctx.shadowBlur = 30 * (0.5 + clamp01(data.onsetStrength));
    ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export const chromaWheelEffectDefinition = {
  ctor: ChromaWheelEffect,
  icon: '❁',
  label: { en: 'Chroma Wheel', ru: 'Радужное колесо' },
  category: 'geometry',
  stateful: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.15, speed: 1.0 },
} satisfies EffectDefinition;
