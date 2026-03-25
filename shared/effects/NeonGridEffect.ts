import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

function lerpColor(a: string, b: string, t: number): string {
  const ah = parseInt(a.replace('#', ''), 16);
  const bh = parseInt(b.replace('#', ''), 16);

  const ar = (ah >> 16) & 255;
  const ag = (ah >> 8) & 255;
  const ab = ah & 255;

  const br = (bh >> 16) & 255;
  const bg = (bh >> 8) & 255;
  const bb = bh & 255;

  const rr = ar + t * (br - ar);
  const rg = ag + t * (bg - ag);
  const rb = ab + t * (bb - ab);

  return `rgb(${rr}, ${rg}, ${rb})`;
}

export class NeonGridEffect extends BaseEffect {
  readonly name = 'Neon Grid';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    const cols = 16;
    const rows = 10;

    const cellW = width / cols;
    const cellH = height / rows;

    const paletteSize = palette.length || 1;

    for (let x = 0; x < cols; x++) {
      for (let y = 0; y < rows; y++) {
        const i = Math.floor((x / cols) * data.frequencies.length);
        const intensity = data.frequencies[i];

        const size = intensity * Math.min(cellW, cellH) * 0.8;

        const cx = x * cellW + cellW / 2;
        const cy = y * cellH + cellH / 2;

        const scaled = intensity * (paletteSize - 1);
        const idx = Math.floor(scaled);
        const t = scaled - idx;

        const c1 = palette[idx] ?? '#fff';
        const c2 = palette[idx + 1] ?? c1;

        const color = lerpColor(c1, c2, t);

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