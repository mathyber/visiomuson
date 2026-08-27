import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const SCANLINE_COUNT = 7;
const IMPACT_COUNT = 6;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Diagonal crimson bars sweeping across a black frame with a light-streak edge, plus scanlines
 * and jagged white impact flashes that slam in on every onset/crossing hit. Originally an
 * AI-generated custom effect, promoted to a regular registered effect.
 */
export class SlashBarsEffect extends BaseEffect {
  readonly name = 'Slash Bars';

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
    const time = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const count = Math.max(8, Math.round(numParam(params, 'barCount', 34)));
    const angle = numParam(params, 'slashAngle', 0.22);
    const edgeWeight = numParam(params, 'edgeWeight', 0.012);

    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );

    const energy = clamp01((data.energySmoothed + data.bass * 0.45 + data.kick * 0.4) / 1.85);
    const onset = clamp01(Math.max(data.onsetStrength, crossingLevel, data.kick, data.transientRate * 0.5));
    const pulse = clamp01(onset + (crossingActive ? 0.75 : 0));

    const thickness = height * (0.012 + edgeWeight * (0.5 + energy));

    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, color(0));
    background.addColorStop(0.48, '#000000');
    background.addColorStop(1, color(1));
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const sweep = ((time * (0.8 + energy * 2.8) + pulse * 0.32) % 1 + 1) % 1;
    const barGradient = ctx.createLinearGradient(0, 0, width, height);
    barGradient.addColorStop(0, color(1));
    barGradient.addColorStop(0.38, color(2));
    barGradient.addColorStop(0.72, color(3));
    barGradient.addColorStop(1, color(1));

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.rotate(-angle);
    for (let i = 0; i < count; i++) {
      const normalized = i / count;
      const lane = normalized * 1.55 - 0.28;
      const travelling = ((sweep + normalized * 0.17) % 1 + 1) % 1;
      const x = (travelling - 0.5) * width * 2.25;
      const y = (lane - 0.5) * height * 1.7;
      const localThickness = thickness * (0.7 + 0.55 * Math.abs(Math.sin(i * 2.31 + time * 3)));
      const cut = width * (0.025 + 0.02 * Math.abs(Math.sin(i * 4.7)));

      ctx.globalAlpha = 0.3 + 0.58 * (0.5 + energy * 0.5);
      ctx.fillStyle = barGradient;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + width * 1.75, y - localThickness * 0.8);
      ctx.lineTo(x + width * 1.75 - cut, y + localThickness * 0.28);
      ctx.lineTo(x + width * 1.35, y + localThickness);
      ctx.lineTo(x + width * 0.82, y + localThickness * 0.35);
      ctx.lineTo(x + width * 0.58 - cut * 1.8, y + localThickness * 1.2);
      ctx.lineTo(x, y + localThickness);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = 0.18 + energy * 0.35;
      ctx.strokeStyle = color(3);
      ctx.lineWidth = height * 0.0015;
      ctx.beginPath();
      ctx.moveTo(x + width * 0.03, y + localThickness * 0.12);
      ctx.lineTo(x + width * 1.68, y - localThickness * 0.68);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.12 + energy * 0.24;
    ctx.fillStyle = color(3);
    for (let j = 0; j < SCANLINE_COUNT; j++) {
      const scanY = height * ((j * 0.173 + time * 0.09) % 1);
      ctx.fillRect(0, scanY, width, height * 0.0015);
    }

    if (pulse > 0.05) {
      ctx.globalAlpha = Math.min(0.9, pulse * 0.72);
      ctx.fillStyle = color(4);
      ctx.fillRect(0, 0, width, height);

      ctx.globalAlpha = Math.min(1, pulse * 0.9);
      for (let k = 0; k < IMPACT_COUNT; k++) {
        const impactX = width * (0.12 + k * 0.17) + Math.sin(time * 9 + k) * width * 0.025;
        const impactY = height * (0.22 + ((k * 0.29 + time * 0.5) % 0.58));
        const impactWidth = width * (0.05 + pulse * 0.09);
        const impactHeight = height * (0.006 + pulse * 0.012);

        ctx.save();
        ctx.translate(impactX, impactY);
        ctx.rotate(-angle * 1.8);
        ctx.fillStyle = color(4);
        ctx.beginPath();
        ctx.moveTo(-impactWidth, 0);
        ctx.lineTo(-impactWidth * 0.25, -impactHeight);
        ctx.lineTo(impactWidth, 0);
        ctx.lineTo(impactWidth * 0.25, impactHeight);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

export const slashBarsEffectDefinition = {
  ctor: SlashBarsEffect,
  icon: '▞',
  label: { en: 'Strobe Slash', ru: 'Строб-полосы' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 0.8, speed: 1.1 },
  params: {
    barCount: {
      type: 'number',
      label: { en: 'Bar Count', ru: 'Кол-во полос' },
      default: 34,
      min: 12,
      max: 54,
      step: 1,
    },
    slashAngle: {
      type: 'number',
      label: { en: 'Diagonal Cut', ru: 'Угол наклона' },
      default: 0.22,
      min: 0.08,
      max: 0.45,
      step: 0.01,
    },
    edgeWeight: {
      type: 'number',
      label: { en: 'Edge Weight', ru: 'Толщина краёв' },
      default: 0.012,
      min: 0.004,
      max: 0.024,
      step: 0.001,
    },
  },
} satisfies EffectDefinition;
