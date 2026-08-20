import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class EdgePulseEffect extends BaseEffect {
  readonly name = 'Edge Pulse';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const energy = clamp01(data.energySmoothed || 0);
    const reach = typeof params.reach === 'number' ? params.reach : 0.75;
    const maxGradientHeight = height * reach;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    const pulse = 0.5 + 0.5 * Math.sin(time * 15);
    const alpha = energy * pulse * 0.9 + 0.1;
    const baseColor = palette[0] ?? '#00ffff';

    const topGradient = ctx.createLinearGradient(0, 0, 0, maxGradientHeight);
    topGradient.addColorStop(0, baseColor);
    topGradient.addColorStop(1, 'rgba(0,0,0,0)');

    const bottomGradient = ctx.createLinearGradient(0, height - maxGradientHeight, 0, height);
    bottomGradient.addColorStop(0, 'rgba(0,0,0,0)');
    bottomGradient.addColorStop(1, baseColor);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = topGradient;
    ctx.fillRect(0, 0, width, maxGradientHeight);
    ctx.fillStyle = bottomGradient;
    ctx.fillRect(0, height - maxGradientHeight, width, maxGradientHeight);
    ctx.restore();
  }
}

export const edgePulseEffectDefinition = {
  ctor: EdgePulseEffect,
  icon: '⬍',
  label: { en: 'Edge Pulse', ru: 'Пульс краёв' },
  category: 'overlay',
  fullscreen: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#00ffff'],
  params: {
    reach: {
      type: 'number',
      label: { en: 'Glow Reach', ru: 'Охват свечения' },
      default: 0.75,
      min: 0.1,
      max: 1,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
