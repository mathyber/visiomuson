import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
import { resolveCrossings } from '../renderUtils.js';

export class CrossingGradientMirrorEffect extends BaseEffect {
  readonly name = 'Crossing Gradient Mirror';

  private mirrored = false;
  private wasActive = false;

  private update(data: AudioData, sources: number[] = []): void {
    const { active } = resolveCrossings(data, sources);
    if (active && !this.wasActive) {
      this.mirrored = !this.mirrored;
    }
    this.wasActive = active;
  }

  tick(data: AudioData): void {
    this.update(data);
  }

  getState(): EffectState {
    return {
      mirrored: this.mirrored,
      wasActive: this.wasActive,
    };
  }

  setState(state: EffectState): void {
    if (typeof state.mirrored === 'boolean') {
      this.mirrored = state.mirrored;
    }
    if (typeof state.wasActive === 'boolean') {
      this.wasActive = state.wasActive;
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
    this.update(data, params.crossingSources as number[] | undefined ?? []);

    const angleDeg =
      typeof params.angle === 'number' ? params.angle : 45;

    // если зеркалено — добавляем 180°
    const angle = (angleDeg + (this.mirrored ? 180 : 0)) * Math.PI / 180;

    const cx = width / 2;
    const cy = height / 2;

    const len = Math.max(width, height);

    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    const gradient = ctx.createLinearGradient(
      cx - dx,
      cy - dy,
      cx + dx,
      cy + dy
    );

    const colors = palette.length > 0 ? palette : ['#ffffff'];

    colors.forEach((color, i) => {
    const t = colors.length === 1
        ? 0
        : i / (colors.length - 1);

    gradient.addColorStop(t, color);
    });

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
}

export const crossingGradientMirrorEffectDefinition = {
  ctor: CrossingGradientMirrorEffect,
  icon: '⇄',
  label: {
    en: 'Gradient Mirror',
    ru: 'Зеркальный градиент',
  },
  category: 'beat',
  fullscreen: true,
  audioBias: {
    bassBoost: 1.0,
    trebleBoost: 1.0,
    speed: 1.0,
  },
  stateful: true,
  params: {
    angle: {
      type: 'number',
      label: { en: 'Angle', ru: 'Угол' },
      default: 45,
      min: 0,
      max: 360,
      step: 1,
    },
  }
} satisfies EffectDefinition;
