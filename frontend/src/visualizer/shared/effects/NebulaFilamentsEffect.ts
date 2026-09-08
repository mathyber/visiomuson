import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getPaletteColor(palette: string[], paletteLength: number, i: number): string {
  return palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';
}

const EMPTY_SOURCES: number[] = [];

function hashSeed(i: number): number {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Traces a smooth bezier path through `points`, forward or in reverse (for closing a ribbon shape). */
function traceBezierPath(ctx: Ctx2D, points: Array<[number, number]>, reverse: boolean): void {
  const first = reverse ? points.length - 1 : 0;
  ctx.moveTo(points[first][0], points[first][1]);
  for (let k = 1; k < points.length; k++) {
    const index = reverse ? points.length - 1 - k : k;
    const previous = reverse ? index + 1 : index - 1;
    const a = points[previous];
    const b = points[index];
    ctx.bezierCurveTo(a[0] + (b[0] - a[0]) * 0.45, a[1], b[0] - (b[0] - a[0]) * 0.45, b[1], b[0], b[1]);
  }
}

type ResolvedParams = {
  filamentCount: number;
  rippleDepth: number;
  driftSpeed: number;
  motes: number;
};

function resolveParams(params: EffectParams): ResolvedParams {
  const filamentCount = params.filamentCount;
  const rippleDepth = params.rippleDepth;
  const driftSpeed = params.driftSpeed;
  const motes = params.motes;
  return {
    filamentCount: Math.round(typeof filamentCount === 'number' ? filamentCount : 22),
    rippleDepth: typeof rippleDepth === 'number' ? rippleDepth : 1.2,
    driftSpeed: typeof driftSpeed === 'number' ? driftSpeed : 0.6,
    motes: Math.round(typeof motes === 'number' ? motes : 70),
  };
}

/**
 * Three drifting light-filament ribbons — bezier-traced ribbon fills with individually stroked
 * strands running through them — over soft glow blobs, with streaking dust motes. Originally an
 * AI-generated custom effect designed for a specific cover image, promoted to a regular
 * registered effect.
 */
export class NebulaFilamentsEffect extends BaseEffect {
  readonly name = 'Nebula Filaments';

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

    const paletteLength = Math.max(1, palette.length);
    const { filamentCount, rippleDepth, driftSpeed, motes } = resolveParams(params);

    const t = this.elapsedSec * driftSpeed;
    const unit = Math.min(width, height);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? EMPTY_SOURCES,
    );
    const beat = crossingActive ? 1 : clamp01(crossingLevel) * 0.25;
    const energy = clamp01(data.energySmoothed);
    const bass = clamp01(data.bass);
    const count = filamentCount;
    const tau = Math.PI * 2;
    const octaveBands = data.octaveBands;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let r = 0; r < 3; r++) {
      const glowX = width * (0.22 + r * 0.29 + Math.sin(t * 0.31 + r) * 0.07);
      const glowY = height * (0.22 + r * 0.29);
      const glow = ctx.createRadialGradient(glowX, glowY, unit * 0.015, glowX, glowY, width * 0.34);
      glow.addColorStop(0, getPaletteColor(palette, paletteLength, r + 1));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.065 + energy * 0.035;
      ctx.fillRect(0, 0, width, height);
    }

    for (let r = 0; r < 3; r++) {
      const centers: Array<[number, number]> = [];
      const spreads: number[] = [];
      const upper: Array<[number, number]> = [];
      const lower: Array<[number, number]> = [];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        const spectrumIndex = Math.min(29, Math.floor(u * 24 + r * 2));
        const spectral = clamp01(octaveBands[spectrumIndex] || 0);
        const px = width * (-0.12 + u * 1.24);
        const bend = Math.sin(u * 5.3 + t * 0.63 + r * 1.85);
        const fold = Math.sin(u * 9.1 - t * 0.39 + r * 2.2);
        const py = height * (0.16 + r * 0.33 + rippleDepth * (0.13 * bend + 0.052 * fold) + (u - 0.5) * (r === 1 ? -0.21 : 0.17));
        const spread = height * (0.028 + 0.077 * (0.5 + 0.5 * Math.sin(u * 6.6 - t * 0.51 + r * 1.6))) * (1 + spectral * 0.32 + bass * 0.16);
        centers.push([px, py]);
        spreads.push(spread);
        upper.push([px, py - spread]);
        lower.push([px, py + spread]);
      }

      const wash = ctx.createLinearGradient(width * 0.03, height * (r * 0.3), width * 0.97, height * (0.3 + r * 0.3));
      wash.addColorStop(0, 'rgba(0,0,0,0)');
      wash.addColorStop(0.26, getPaletteColor(palette, paletteLength, r));
      wash.addColorStop(0.64, getPaletteColor(palette, paletteLength, r + 1));
      wash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wash;
      ctx.globalAlpha = 0.085 + energy * 0.06;
      ctx.beginPath();
      traceBezierPath(ctx, upper, false);
      ctx.lineTo(lower[8][0], lower[8][1]);
      for (let k = 7; k >= 0; k--) {
        const a = lower[k + 1];
        const b = lower[k];
        ctx.bezierCurveTo(a[0] + (b[0] - a[0]) * 0.45, a[1], b[0] - (b[0] - a[0]) * 0.45, b[1], b[0], b[1]);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = wash;
      for (let group = 0; group < 3; group++) {
        ctx.beginPath();
        for (let j = group; j < count; j += 3) {
          const v = (j / Math.max(1, count - 1)) * 2 - 1;
          const points: Array<[number, number]> = [];
          for (let k = 0; k <= 8; k++) {
            const twist = Math.cos((k / 8) * 4.9 + t * 0.45 + r * 1.7);
            const filamentY = centers[k][1] + spreads[k] * (v * twist + Math.sin(v * 3.1 + k * 0.68 + t * 0.3) * 0.18);
            points.push([centers[k][0], filamentY]);
          }
          traceBezierPath(ctx, points, false);
        }
        ctx.lineWidth = unit * (0.00065 + group * 0.00026);
        ctx.globalAlpha = 0.24 + group * 0.1 + energy * 0.12 + beat * 0.12;
        ctx.stroke();
      }

      ctx.beginPath();
      traceBezierPath(ctx, upper, false);
      ctx.strokeStyle = getPaletteColor(palette, paletteLength, r + 2);
      ctx.globalAlpha = 0.22 + beat * 0.23;
      ctx.lineWidth = unit * 0.00115;
      ctx.stroke();
    }

    for (let group = 0; group < 3; group++) {
      ctx.beginPath();
      for (let i = group; i < motes; i += 3) {
        const a = hashSeed(i + 1);
        const b = hashSeed(i + 117);
        const depth = hashSeed(i + 431);
        const travel = (a + t * (0.022 + depth * 0.038)) % 1;
        const px = width * (travel * 1.12 - 0.06);
        const py = height * (b + Math.sin(travel * 6.5 + t * 0.35 + a * tau) * 0.065);
        const length = unit * (0.0018 + depth * depth * 0.009) * (1 + beat * 0.5);
        ctx.moveTo(px - length, py + length * 0.38);
        ctx.quadraticCurveTo(px, py - length * 0.45, px + length, py - length * 0.7);
        if (i % 5 === 0) {
          ctx.moveTo(px - length * 0.2, py - length * 0.8);
          ctx.lineTo(px + length * 0.15, py + length * 0.6);
        }
      }
      ctx.strokeStyle = getPaletteColor(palette, paletteLength, group + 1);
      ctx.lineWidth = unit * (0.0007 + group * 0.00035);
      ctx.globalAlpha = 0.35 + group * 0.15 + beat * 0.14;
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const nebulaFilamentsEffectDefinition = {
  ctor: NebulaFilamentsEffect,
  icon: '🌌',
  label: { en: 'Nebula Filaments', ru: 'Нити туманности' },
  category: 'light',
  stateful: true,
  audioBias: { bassBoost: 1.15, trebleBoost: 1.0, speed: 0.9 },
  defaultPalette: ['#7C4DFF', '#00E5FF', '#FF4FA3', '#FFD54F', '#0A0E2C'],
  params: {
    filamentCount: {
      type: 'number',
      label: { en: 'Filament Count', ru: 'Нити световых потоков' },
      default: 22,
      min: 10,
      max: 22,
      step: 1,
    },
    rippleDepth: {
      type: 'number',
      label: { en: 'Ribbon Curl', ru: 'Изгибы воздушных лент' },
      default: 1.2,
      min: 0.25,
      max: 1.2,
      step: 0.05,
    },
    driftSpeed: {
      type: 'number',
      label: { en: 'Drift Speed', ru: 'Скорость течения' },
      default: 0.6,
      min: 0.05,
      max: 0.6,
      step: 0.01,
    },
    motes: {
      type: 'number',
      label: { en: 'Glowing Motes', ru: 'Светящиеся пылинки' },
      default: 70,
      min: 15,
      max: 70,
      step: 1,
    },
  },
} satisfies EffectDefinition;
