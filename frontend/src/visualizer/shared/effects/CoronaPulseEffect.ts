import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const PETAL_COUNT = 180;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class CoronaPulseEffect extends BaseEffect {
  readonly name = 'Corona Pulse';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const reactivity = typeof params.reactivity === 'number' ? params.reactivity : 1;

    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = Math.min(centerX, centerY) * 0.9;
    const resScale = Math.min(width, height) / 1080;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    // bass/mid/treble are already normalized to 0-1 by the audio analyser — no extra ×4/×3/×5
    // boost here. That boost used to saturate these at 1 the moment bass/mid/treble crossed
    // ~0.25/0.33/0.2 (which most tracks do within the first few seconds and then stay above for
    // the rest of the song), so the shape "inflated" once at the start and then sat pinned at
    // its max size for the whole track instead of breathing with the music.
    const bassIntensity = clamp01(data.bass || 0);
    const midIntensity = clamp01(data.mid || 0);
    const trebleIntensity = clamp01(data.treble || 0);

    const paletteLength = Math.max(1, palette.length);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Offset amplitudes scale with maxRadius (not fixed px) so the pulse reads at any render
    // resolution, and are large enough relative to the 0.7*maxRadius baseline to be clearly
    // visible instead of a few-percent wobble. `reactivity` is a user-facing multiplier on top.
    const bassAmplitude = maxRadius * 0.22 * reactivity;
    const midAmplitude = maxRadius * 0.14 * reactivity;
    const trebleAmplitude = maxRadius * 0.08 * reactivity;

    for (let i = 0; i < PETAL_COUNT; i++) {
      const angle = (i / PETAL_COUNT) * Math.PI * 2 + time * 0.8;
      const bassOffset = Math.sin(angle * 4 + time * 5) * bassIntensity * bassAmplitude;
      const midOffset = Math.cos(angle * 8 + time * 7) * midIntensity * midAmplitude;
      const trebleOffset = Math.sin(angle * 12 + time * 12) * trebleIntensity * trebleAmplitude;

      const radiusOuter = maxRadius * 0.7 + bassOffset + midOffset + trebleOffset;
      const radiusInner = radiusOuter * 0.6;

      const xOuter = centerX + radiusOuter * Math.cos(angle);
      const yOuter = centerY + radiusOuter * Math.sin(angle);
      const xInner = centerX + radiusInner * Math.cos(angle);
      const yInner = centerY + radiusInner * Math.sin(angle);

      const strokeColor = palette[i % paletteLength] ?? '#ffffff';

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = (2 + trebleIntensity * 4 * reactivity) * resScale;
      ctx.beginPath();
      ctx.moveTo(xInner, yInner);
      ctx.lineTo(xOuter, yOuter);
      ctx.stroke();

      ctx.beginPath();
      ctx.fillStyle = strokeColor;
      ctx.ellipse(xOuter, yOuter, (4 + bassIntensity * 10 * reactivity) * resScale, (2 + midIntensity * 7 * reactivity) * resScale, angle, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export const coronaPulseEffectDefinition = {
  ctor: CoronaPulseEffect,
  icon: '✷',
  label: { en: 'Corona Pulse', ru: 'Пульс короны' },
  category: 'geometry',
  audioBias: { bassBoost: 1.4, trebleBoost: 1.3, speed: 1.0 },
  params: {
    reactivity: {
      type: 'number',
      label: { en: 'Reactivity', ru: 'Реактивность' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
