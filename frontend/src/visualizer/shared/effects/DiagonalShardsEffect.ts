import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const IMPACT_STREAK_COUNT = 7;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Crimson-and-black angular shards slashing diagonally across the frame, strobing brighter on
 * percussion with a white impact flash, light streaks, and aggressive camera shake. Originally an
 * AI-generated custom effect, promoted to a regular registered effect.
 *
 * Dropped one bug during the port: the AI original ended with an extra unmatched `ctx.restore()`
 * (only one `ctx.save()` exists in the whole function, right before the shard loop, already
 * balanced by its own `ctx.restore()`) — the trailing one would pop one level too many off the
 * canvas state stack, into whatever save the host renderer wraps this draw() call in.
 */
export class DiagonalShardsEffect extends BaseEffect {
  readonly name = 'Diagonal Shards';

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
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const energy = clamp01(data.energy);
    const percussion = Math.max(data.kick, data.snare, data.transientRate, data.onsetStrength);
    const { active: crossingActiveBool, level: crossingLevelRaw } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );
    const crossingLevel = clamp01(crossingLevelRaw);
    const crossingHit = crossingActiveBool ? 1 : 0;
    const impact = Math.max(percussion, crossingLevel * 0.9, crossingHit);

    const count = Math.max(1, Math.round(numParam(params, 'shardCount', 88)));
    const intensity = numParam(params, 'slashIntensity', 0.9);

    const shake = (width + height) * 0.006 * (impact * 1.8 + energy * 0.25);
    const shakeX = Math.sin(t * 91.7) * shake;
    const shakeY = Math.cos(t * 107.3) * shake * 0.7;

    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, color(1));
    background.addColorStop(0.45, color(0));
    background.addColorStop(1, color(2));
    ctx.fillStyle = background;
    ctx.globalAlpha = 0.97;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(shakeX, shakeY);
    ctx.globalCompositeOperation = 'source-over';

    for (let i = 0; i < count; i++) {
      const seed = i * 17.371;
      const drift = t * (0.035 + energy * 0.11) + i * 0.013;
      const px = (((Math.sin(seed * 2.13) * 0.5 + 0.5 + drift * 0.42) % 1) + 1) % 1;
      const py = (((Math.cos(seed * 1.71) * 0.5 + 0.5 + drift * 0.67 + i * 0.021) % 1) + 1) % 1;
      const cx = px * width;
      const cy = py * height;
      const angle = -0.66 + Math.sin(seed * 0.77 + t * 0.9) * 0.12;
      const alongX = Math.cos(angle);
      const alongY = Math.sin(angle);
      const perpX = -alongY;
      const perpY = alongX;
      const length = width * (0.055 + (Math.sin(seed * 3.1) * 0.5 + 0.5) * 0.13) * (0.8 + intensity * 0.35);
      const thick = height * (0.006 + (Math.cos(seed * 2.4) * 0.5 + 0.5) * 0.018) * intensity;
      const tip = length * (0.5 + (Math.sin(seed * 4.2) * 0.5 + 0.5) * 0.35);
      const rear = length * (0.35 + (Math.cos(seed * 1.3) * 0.5 + 0.5) * 0.25);
      const skew = thick * (1.5 + (Math.sin(seed) * 0.5 + 0.5) * 2);
      const ax = cx - alongX * rear;
      const ay = cy - alongY * rear;
      const bx = cx + alongX * tip;
      const by = cy + alongY * tip;

      ctx.beginPath();
      ctx.moveTo(ax + perpX * thick, ay + perpY * thick);
      ctx.lineTo(cx + perpX * (thick * 0.42), cy + perpY * (thick * 0.42));
      ctx.lineTo(bx, by);
      ctx.lineTo(cx - perpX * (thick * 0.65), cy - perpY * (thick * 0.65));
      ctx.lineTo(ax - perpX * thick - alongX * skew, ay - perpY * thick - alongY * skew);
      ctx.closePath();
      ctx.fillStyle = color(i + 2);
      ctx.globalAlpha = 0.35 + (Math.sin(seed * 2.7) * 0.5 + 0.5) * 0.5;
      ctx.fill();
      ctx.lineWidth = height * 0.0018;
      ctx.strokeStyle = color(i + 1);
      ctx.globalAlpha = 0.65;
      ctx.stroke();

      const inner = thick * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx - alongX * rear * 0.66 + perpX * inner, cy - alongY * rear * 0.66 + perpY * inner);
      ctx.lineTo(cx + alongX * tip * 0.78, cy + alongY * tip * 0.78);
      ctx.lineTo(cx - alongX * rear * 0.22 - perpX * inner * 0.7, cy - alongY * rear * 0.22 - perpY * inner * 0.7);
      ctx.closePath();
      ctx.fillStyle = color(i);
      ctx.globalAlpha = 0.8;
      ctx.fill();

      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.moveTo(ax - alongX * width * 0.035, ay - alongY * width * 0.035);
        ctx.lineTo(ax + alongX * length * 0.62, ay + alongY * length * 0.62);
        ctx.lineWidth = height * 0.0025;
        ctx.strokeStyle = color(i + 3);
        ctx.globalAlpha = 0.3 + impact * 0.45;
        ctx.stroke();
      }
    }
    ctx.restore();

    if (impact > 0.03) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.72, impact * 0.58 + crossingHit * 0.12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      ctx.globalAlpha = Math.min(0.85, impact * 0.8);
      for (let j = 0; j < IMPACT_STREAK_COUNT; j++) {
        const q = j * 9.17 + t * 3.2;
        const ix = (Math.sin(q) * 0.5 + 0.5) * width;
        const iy = (Math.cos(q * 1.4) * 0.5 + 0.5) * height;
        const reach = (width + height) * (0.025 + impact * 0.045);
        const spread = height * (0.003 + impact * 0.007);

        ctx.beginPath();
        ctx.moveTo(ix - reach, iy - spread);
        ctx.lineTo(ix + reach, iy + spread);
        ctx.moveTo(ix - reach * 0.72, iy + spread * 2.1);
        ctx.lineTo(ix + reach * 0.72, iy - spread * 2.1);
        ctx.lineWidth = spread;
        ctx.strokeStyle = color(j + 1);
        ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}

export const diagonalShardsEffectDefinition = {
  ctor: DiagonalShardsEffect,
  icon: '⧨',
  label: { en: 'Diagonal Shards', ru: 'Диагональные осколки' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.15, trebleBoost: 1.0, speed: 1.1 },
  defaultPalette: ['#0a0002', '#4a0008', '#8f0014', '#ff1030', '#ff6a8a'],
  params: {
    shardCount: {
      type: 'number',
      label: { en: 'Shard Count', ru: 'Кол-во осколков' },
      default: 88,
      min: 30,
      max: 125,
      step: 1,
    },
    slashIntensity: {
      type: 'number',
      label: { en: 'Slash Intensity', ru: 'Интенсивность разрезов' },
      default: 0.9,
      min: 0.5,
      max: 1.2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
