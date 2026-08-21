import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

export class NeonGridEffect extends BaseEffect {
  readonly name = 'Neon Grid';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const cellSize = Math.min(width, height) / 16;
    const resScale = Math.min(width, height) / 1080;
    const cols = Math.max(1, Math.round(width / cellSize));
    const rows = Math.max(1, Math.round(height / cellSize));

    const cellW = width / cols;
    const cellH = height / rows;

    const paletteSize = palette.length || 1;

    for (let x = 0; x < cols; x++) {
      for (let y = 0; y < rows; y++) {
        const i = Math.floor((x / cols) * data.frequencies.length);
        const intensity = Math.min(1, Math.max(0, data.frequencies[i]));

        const size = intensity * Math.min(cellW, cellH) * 0.8;

        const cx = x * cellW + cellW / 2;
        const cy = y * cellH + cellH / 2;

        const colorIndex = Math.floor(intensity * (paletteSize - 1));
        const color = palette[colorIndex] ?? '#ffffff';

        ctx.fillStyle = color;

        if (crossingActive) {
          ctx.shadowBlur = (20 + intensity * 30) * resScale;
          ctx.shadowColor = color;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.beginPath();
        ctx.rect(cx - size / 2, cy - size / 2, size, size);
        ctx.fill();
      }
    }

    ctx.shadowBlur = 0;
  }
}

export const neonGridEffectDefinition = {
  ctor: NeonGridEffect,
  icon: '█',
  label: { en: 'Neon Grid', ru: 'Неоновая сетка' },
  category: 'geometry',
  fullscreen: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 0.4, speed: 0.7 },
} satisfies EffectDefinition;
