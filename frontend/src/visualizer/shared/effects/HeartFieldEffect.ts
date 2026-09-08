import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function getPaletteColor(palette: string[], paletteLength: number, i: number): string {
  return palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';
}

const EMPTY_SOURCES: number[] = [];

/** Traces a heart outline centered on the current transform origin, sized `size`, puffed out by `pulse`. */
function drawHeartPath(ctx: Ctx2D, size: number, pulse: number): void {
  const w = size * (0.78 + pulse * 0.1);
  const h = size * (0.72 + pulse * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, h * 0.92);
  ctx.bezierCurveTo(-w * 0.18, h * 0.7, -w * 0.98, h * 0.2, -w * 0.9, -h * 0.18);
  ctx.bezierCurveTo(-w * 0.84, -h * 0.68, -w * 0.2, -h * 0.82, 0, -h * 0.32);
  ctx.bezierCurveTo(w * 0.2, -h * 0.82, w * 0.84, -h * 0.68, w * 0.9, -h * 0.18);
  ctx.bezierCurveTo(w * 0.98, h * 0.2, w * 0.18, h * 0.7, 0, h * 0.92);
  ctx.closePath();
}

type ResolvedParams = {
  heartCount: number;
};

function resolveParams(params: EffectParams): ResolvedParams {
  const heartCount = params.heartCount;
  return {
    heartCount: Math.max(1, Math.floor(typeof heartCount === 'number' ? heartCount : 150)),
  };
}

/**
 * A scattered field of glowing hearts (each with a soft shadow layer, a brighter inner fill, and
 * an outline stroke) drifting and pulsing to the beat, over faint wavy background lines.
 * Originally an AI-generated custom effect ("сердечки везде"), promoted to a regular registered
 * effect.
 */
export class HeartFieldEffect extends BaseEffect {
  readonly name = 'Heart Field';

  private elapsedSec = 0;

  override tick(data: AudioData): void {
    this.elapsedSec += data.deltaTime;
  }

  override getState(): EffectState {
    return { elapsedSec: this.elapsedSec };
  }

  override setState(state: EffectState): void {
    this.elapsedSec = typeof state.elapsedSec === 'number' ? state.elapsedSec : 0;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.elapsedSec += data.deltaTime;
    const t = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);
    const { heartCount: count } = resolveParams(params);
    const minSide = Math.min(width, height);
    const { active: crossingActive, level: beatLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? EMPTY_SOURCES,
    );
    const beat = crossingActive ? 1 : beatLevel;
    const energy = data.energySmoothed;
    const wave = data.waveform;
    const octaveBands = data.octaveBands;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let i = 0; i < count; i++) {
      const u = (i * 0.61803398875 + 0.137) % 1;
      const v = (i * 0.754877666 + 0.271) % 1;
      const waveSample = wave.length > 0 ? wave[(i * 37) % wave.length] || 0 : 0;
      const band = octaveBands.length > 0 ? octaveBands[(i * 7) % octaveBands.length] || 0 : 0;
      const pulse = Math.max(0, beat * (0.45 + ((i * 17) % 11) / 20) + energy * 0.35 + Math.abs(waveSample) * 0.18 + band * 0.22);
      const x = width * ((u + Math.sin(t * (0.08 + (i % 5) * 0.013) + i) * 0.035 + 1) % 1);
      const y = height * ((v + Math.cos(t * (0.06 + (i % 7) * 0.011) + i * 1.7) * 0.035 + 1) % 1);
      const size = minSide * (0.012 + ((i * 29) % 17) / 850) * (1 + pulse * 0.85);
      const angle = Math.sin(i * 2.31 + t * (0.12 + (i % 4) * 0.025)) * 0.48 + waveSample * 0.3;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      ctx.globalAlpha = 0.16 + 0.42 * ((i % 5) / 4) + pulse * 0.3;
      ctx.shadowColor = getPaletteColor(palette, paletteLength, i + 2);
      ctx.shadowBlur = size * (0.8 + pulse * 1.5);
      drawHeartPath(ctx, size * 1.18, pulse);
      ctx.fillStyle = getPaletteColor(palette, paletteLength, i);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.28 + pulse * 0.35;
      drawHeartPath(ctx, size * 0.82, pulse);
      ctx.fillStyle = getPaletteColor(palette, paletteLength, i + 1);
      ctx.fill();

      ctx.globalAlpha = 0.55 + pulse * 0.35;
      ctx.lineWidth = Math.max(minSide * 0.001, size * 0.055);
      ctx.strokeStyle = getPaletteColor(palette, paletteLength, i + 3);
      drawHeartPath(ctx, size * 1.08, pulse);
      ctx.stroke();

      ctx.restore();
    }

    ctx.globalAlpha = 0.12 + beatLevel * 0.12;
    ctx.lineWidth = minSide * 0.0012;
    ctx.strokeStyle = getPaletteColor(palette, paletteLength, 0);
    for (let j = 0; j < 12; j++) {
      const yy = (height * (j + 0.5)) / 12 + Math.sin(t * 0.4 + j) * height * 0.012;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(
        width * 0.24, yy + Math.sin(t + j) * height * 0.04,
        width * 0.72, yy - Math.cos(t * 0.8 + j) * height * 0.04,
        width, yy,
      );
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const heartFieldEffectDefinition = {
  ctor: HeartFieldEffect,
  icon: '💞',
  label: { en: 'Heart Field', ru: 'Сердечки везде' },
  category: 'particles',
  stateful: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.1, speed: 1.0 },
  params: {
    heartCount: {
      type: 'number',
      label: { en: 'Heart Count', ru: 'Количество сердечек' },
      default: 150,
      min: 40,
      max: 220,
      step: 10,
    },
  },
} satisfies EffectDefinition;
