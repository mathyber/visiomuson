import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class Waveform extends BaseEffect {
  readonly name = 'Waveform';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const base = typeof params.lineWidth === 'number' ? params.lineWidth : 3;
    const lineWidth = data.isBeat ? base * (5 / 3) : base;
    const midY = height / 2;
    const amp = height * 0.45;
    const sliceWidth = width / data.waveform.length;

    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Build a gradient along the X axis using the palette
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    const stops = palette.length;
    palette.forEach((color, i) => {
      gradient.addColorStop(stops === 1 ? 0 : i / (stops - 1), color);
      if (stops === 1) gradient.addColorStop(1, color);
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
  }
}
