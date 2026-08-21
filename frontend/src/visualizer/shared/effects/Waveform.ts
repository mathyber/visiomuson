import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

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
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const base = typeof params.lineWidth === 'number' ? params.lineWidth : 3;
    const resScale = Math.min(width, height) / 1080;
    const lineWidth = (crossingActive ? base * (5 / 3) : base) * resScale;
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
  icon: '▃',
  label: { en: 'Waveform', ru: 'Волновая форма' },
  category: 'geometry',
  fullscreen: true,
  audioBias: { bassBoost: 0.5, trebleBoost: 0.5, speed: 1.2 },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line width', ru: 'Толщина линии' },
      default: 3,
      min: 1,
      max: 20,
      step: 0.5,
    },
  },
} satisfies EffectDefinition;
