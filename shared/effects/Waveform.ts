import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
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

export const waveformEffectDefinition = {
  ctor: Waveform,
  icon: '\u2583',
  label: { en: 'Waveform', ru: '\u0412\u043e\u043b\u043d\u043e\u0432\u0430\u044f \u0444\u043e\u0440\u043c\u0430' },
  audioBias: { bassBoost: 0.5, trebleBoost: 0.5, speed: 1.2 },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line width', ru: '\u0422\u043e\u043b\u0449\u0438\u043d\u0430 \u043b\u0438\u043d\u0438\u0438' },
      default: 3,
      min: 1,
      max: 20,
      step: 0.5,
    },
  },
} satisfies EffectDefinition;
