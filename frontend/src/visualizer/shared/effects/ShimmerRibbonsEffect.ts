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

type RibbonPoint = { x: number; y: number; nx: number; ny: number; r: number; twist: number };

type ResolvedParams = {
  ribbonCount: number;
  ribbonWidth: number;
  flowSpeed: number;
};

function resolveParams(params: EffectParams): ResolvedParams {
  const ribbonCount = params.ribbonCount;
  const ribbonWidth = params.ribbonWidth;
  const flowSpeed = params.flowSpeed;
  return {
    ribbonCount: Math.round(typeof ribbonCount === 'number' ? ribbonCount : 8),
    ribbonWidth: typeof ribbonWidth === 'number' ? ribbonWidth : 0.065,
    flowSpeed: typeof flowSpeed === 'number' ? flowSpeed : 1.8,
  };
}

/**
 * A handful of silk-like ribbons flowing across the frame — each traced as a normal-offset band
 * (so it reads as a twisting 3D strip, not a flat stroke) with a 5-stop sheen gradient, a soft
 * wavy edge highlight, drifting dust, and diamond-shaped sparks thrown off the ribbons on beats.
 * Originally an AI-generated custom effect, promoted to a regular registered effect.
 */
export class ShimmerRibbonsEffect extends BaseEffect {
  readonly name = 'Shimmer Ribbons';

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
    const { ribbonCount, ribbonWidth, flowSpeed } = resolveParams(params);

    const t = this.elapsedSec;
    const unit = Math.min(width, height);
    const count = ribbonCount;
    const bass = clamp01(data.bass);
    const energy = clamp01(data.energySmoothed);
    const treble = clamp01(data.treble);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? EMPTY_SOURCES,
    );
    const beat = crossingActive ? 1 : clamp01(crossingLevel) * 0.35;
    const speed = t * flowSpeed;
    const octaveBands = data.octaveBands;

    const ribbonAt = (j: number, u: number): RibbonPoint => {
      const phase = j * 0.79 + speed * (j % 2 ? -0.32 : 0.38);
      const band = clamp01(octaveBands[(j * 4 + 2) % 30] || 0);
      const wave = Math.sin(u * 6.7 + phase);
      const ripple = Math.sin(u * 13.2 - phase * 1.4);
      const envelope = Math.sin(Math.PI * clamp01(u));
      const y = height * (0.12 + (j / Math.max(1, count - 1)) * 0.76 + wave * (0.09 + bass * 0.033) + ripple * 0.032 * envelope);
      const slope = (height / width) * (Math.cos(u * 6.7 + phase) * 6.7 * (0.09 + bass * 0.033) + Math.cos(u * 13.2 - phase * 1.4) * 0.42 * envelope);
      const twist = Math.sin(u * 9.5 + phase * 1.7);
      const thickness = unit * ribbonWidth * (0.24 + 0.76 * envelope) * (0.13 + 0.87 * Math.abs(twist)) * (1 + band * 0.7 + beat * 0.18);
      const inv = 1 / Math.sqrt(1 + slope * slope);
      return { x: width * u, y, nx: -slope * inv, ny: inv, r: thickness, twist };
    };

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < 2; i++) {
      const gx = width * (0.28 + i * 0.45 + Math.sin(speed * 0.12 + i) * 0.08);
      const gy = height * (0.4 + i * 0.2);
      const radius = Math.max(width, height) * 0.52;
      const haze = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius);
      haze.addColorStop(0, getPaletteColor(palette, paletteLength, i * 2 + 1));
      haze.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.11 + energy * 0.07;
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.fillStyle = getPaletteColor(palette, paletteLength, paletteLength - 1);
    for (let i = 0; i < 64; i++) {
      const depth = hashSeed(i + 87);
      const px = ((hashSeed(i + 7) + speed * (0.006 + depth * 0.013)) % 1) * width;
      const py = (hashSeed(i + 203) + Math.sin(speed * 0.23 + i) * 0.015) * height;
      const size = unit * (0.0007 + depth * 0.0015);
      ctx.globalAlpha = (0.17 + depth * 0.45) * (0.65 + 0.35 * Math.sin(t * (0.5 + depth) + i));
      ctx.fillRect(px, py, size * (1 + treble * 2), size);
    }

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let j = 0; j < count; j++) {
      const points: RibbonPoint[] = [];
      for (let k = 0; k <= 36; k++) points.push(ribbonAt(j, -0.04 + (k / 36) * 1.08));

      const sheen = ctx.createLinearGradient(0, (height * j) / count, width, height * (1 - j / count));
      sheen.addColorStop(0, getPaletteColor(palette, paletteLength, j));
      sheen.addColorStop(0.32, getPaletteColor(palette, paletteLength, j + 1));
      sheen.addColorStop(0.56, getPaletteColor(palette, paletteLength, paletteLength - 1));
      sheen.addColorStop(0.73, getPaletteColor(palette, paletteLength, j + 2));
      sheen.addColorStop(1, getPaletteColor(palette, paletteLength, j));

      ctx.fillStyle = sheen;
      ctx.globalAlpha = 0.31 + energy * 0.18;
      ctx.beginPath();
      for (let k = 0; k < points.length; k++) {
        const p = points[k];
        const x = p.x + p.nx * p.r;
        const y = p.y + p.ny * p.r;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let k = points.length - 1; k >= 0; k--) {
        const p = points[k];
        ctx.lineTo(p.x - p.nx * p.r, p.y - p.ny * p.r);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = sheen;
      ctx.beginPath();
      for (let k = 0; k < points.length; k++) {
        const p = points[k];
        const edge = p.r * Math.sin((k / 36) * 8 + j * 0.6 + speed * 0.21) * 0.82;
        const x = p.x + p.nx * edge;
        const y = p.y + p.ny * edge;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.globalAlpha = 0.1 + beat * 0.045;
      ctx.lineWidth = unit * (0.012 + bass * 0.004);
      ctx.stroke();
      ctx.globalAlpha = 0.72 + beat * 0.25;
      ctx.lineWidth = unit * (0.0013 + energy * 0.0011);
      ctx.stroke();
    }

    for (let group = 0; group < 3; group++) {
      ctx.fillStyle = getPaletteColor(palette, paletteLength, group + 2);
      ctx.globalAlpha = 0.7 + beat * 0.25;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const id = group * 10 + i;
        const j = id % count;
        const u = (((hashSeed(id + 701) + speed * (0.035 + hashSeed(id + 109) * 0.04)) % 1) + 1) % 1;
        const p = ribbonAt(j, u);
        const spread = (hashSeed(id + 999) - 0.5) * 3.2;
        const x = p.x + p.nx * p.r * spread;
        const y = p.y + p.ny * p.r * spread;
        const length = unit * (0.005 + hashSeed(id + 91) * 0.009) * (1 + treble * 0.8 + beat * 0.5);
        const thin = unit * (0.001 + hashSeed(id + 24) * 0.0012);
        ctx.moveTo(x - p.ny * length, y + p.nx * length);
        ctx.lineTo(x + p.nx * thin, y + p.ny * thin);
        ctx.lineTo(x + p.ny * length, y - p.nx * length);
        ctx.lineTo(x - p.nx * thin, y - p.ny * thin);
        ctx.closePath();
      }
      ctx.fill();
    }

    ctx.restore();
  }
}

export const shimmerRibbonsEffectDefinition = {
  ctor: ShimmerRibbonsEffect,
  icon: '🎗',
  label: { en: 'Shimmer Ribbons', ru: 'Мерцающие ленты' },
  category: 'light',
  stateful: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 1.15, speed: 1.0 },
  defaultPalette: ['#4D20A3', '#AE57EC', '#FF637C', '#FFB75E', '#55D9D1', '#FFF0D4'],
  params: {
    ribbonCount: {
      type: 'number',
      label: { en: 'Ribbon Count', ru: 'Количество световых лент' },
      default: 8,
      min: 4,
      max: 8,
      step: 1,
    },
    ribbonWidth: {
      type: 'number',
      label: { en: 'Ribbon Width', ru: 'Ширина шёлковых лент' },
      default: 0.065,
      min: 0.015,
      max: 0.065,
      step: 0.005,
    },
    flowSpeed: {
      type: 'number',
      label: { en: 'Flow Speed', ru: 'Скорость течения' },
      default: 1.8,
      min: 0.2,
      max: 1.8,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
