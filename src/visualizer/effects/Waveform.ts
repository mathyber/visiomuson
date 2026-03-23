import { BaseEffect } from '../BaseEffect.js';
import type { Ctx2D } from '../BaseEffect.js';
import type { AudioData } from '../../audio/types.js';

export class Waveform extends BaseEffect {
  readonly name = 'Waveform';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    const lineWidth = data.isBeat ? 5 : 3;
    const midY = height / 2;
    const amp = height * 0.45;
    const sliceWidth = width / data.waveform.length;

    if (data.isBeat) {
      ctx.shadowColor = palette[0] ?? '#ffffff';
      ctx.shadowBlur = 20;
    }

    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Build a gradient along the X axis using the palette
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    const stops = palette.length;
    palette.forEach((color, i) => {
      gradient.addColorStop(i / (stops - 1), color);
    });
    ctx.strokeStyle = gradient;

    ctx.beginPath();
    for (let i = 0; i < data.waveform.length; i++) {
      const x = i * sliceWidth;
      const y = midY + data.waveform[i] * amp;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    if (data.isBeat) {
      ctx.shadowBlur = 0;
    }
  }
}
