import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
import { resolveCrossings } from '../renderUtils.js';

export class LaserBurstEffect extends BaseEffect {
  readonly name = 'Laser Burst';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const laserCount = Math.max(1, Math.floor(typeof params.laserCount === 'number' ? params.laserCount : 20));
    const lineThickness = typeof params.lineThickness === 'number' ? params.lineThickness : 8;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const t = this.elapsedSec;

    const cx = width / 2;
    const cy = height / 2;
    const maxLen = (Math.min(width, height) * 0.9) / 2;
    const resScale = Math.min(width, height) / 1080;
    const bass = data.bass || 0;
    const paletteLength = Math.max(1, palette.length);

    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const pulse = crossingActive ? 1 : 0.3 + 0.7 * crossingLevel;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = (2 + lineThickness) * resScale;

    for (let i = 0; i < laserCount; i++) {
      const angle = (i / laserCount) * Math.PI * 2 + t * 1.5;
      const bassMod = 0.5 + 0.5 * bass;
      const length = maxLen * bassMod * (0.7 + 0.3 * Math.sin(t * 4 + i));

      const baseColor = palette[i % paletteLength] ?? '#ffffff';

      const grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
      grad.addColorStop(0, `rgba(255,255,255,${pulse})`);
      grad.addColorStop(0.4, baseColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
      ctx.stroke();

      const glowRadius = (8 + 12 * bass) * resScale;
      const glowAlpha = 0.2 + 0.4 * pulse * Math.abs(Math.sin(t * 20 + i));
      ctx.fillStyle = baseColor;
      ctx.globalAlpha = glowAlpha;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * length * 0.15, cy + Math.sin(angle) * length * 0.15, glowRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (crossingActive) {
      const flashRadius = (30 + 40 * bass) * resScale;
      const flashAlpha = 0.7 + 0.3 * Math.sin(t * 40);
      const centerGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, flashRadius);
      centerGrad.addColorStop(0, `rgba(255,255,255,${flashAlpha})`);
      centerGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = centerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, flashRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export const laserBurstEffectDefinition = {
  ctor: LaserBurstEffect,
  icon: '⌖',
  label: { en: 'Laser Burst', ru: 'Лазерная вспышка' },
  category: 'light',
  fullscreen: true,
  audioBias: { bassBoost: 1.4, trebleBoost: 0.7, speed: 1.0 },
  params: {
    laserCount: {
      type: 'number',
      label: { en: 'Number of Lasers', ru: 'Количество лучей' },
      default: 20,
      min: 1,
      max: 20,
      step: 1,
    },
    lineThickness: {
      type: 'number',
      label: { en: 'Laser Thickness', ru: 'Толщина луча' },
      default: 8,
      min: 1,
      max: 8,
      step: 0.5,
    },
  },
} satisfies EffectDefinition;
