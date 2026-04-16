import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class NeonGridEffect extends BaseEffect {
  readonly name = 'Neon Grid';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    const cellSize = width / 16;
    const cols = 16;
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

        if (data.isBeat) {
          ctx.shadowBlur = 20 + intensity * 30;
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
  icon: '\u2588',
  label: { en: 'Neon Grid', ru: '\u041d\u0435\u043e\u043d\u043e\u0432\u0430\u044f \u0441\u0435\u0442\u043a\u0430' },
  audioBias: { bassBoost: 1.2, trebleBoost: 0.4, speed: 0.7 },
} satisfies EffectDefinition;
