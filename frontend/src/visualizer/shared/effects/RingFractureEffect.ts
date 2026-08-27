import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const RING_COUNT = 5;
const RAY_COUNT = 34;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Concentric rings of short rectangular bars that fracture outward in syncopated bursts, with
 * bright white-accented bars, radial light rays, and rapid zoom-punches on every beat. Originally
 * an AI-generated custom effect, promoted to a regular registered effect.
 *
 * Background is deliberately transparent: the AI original opened with an opaque
 * `fillRect(palette[0])` covering the whole frame — dropped so this layer composites over
 * whatever is beneath it instead of painting a solid backdrop. The soft radial glow wash right
 * after it stays, since that's translucent atmosphere, not a hard background.
 */
export class RingFractureEffect extends BaseEffect {
  readonly name = 'Ring Fracture';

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

    const energy = clamp01(data.energy);
    const bass = clamp01(data.bass);
    const kick = clamp01(data.kick);
    const { active: crossingActiveBool, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );
    const active = crossingActiveBool ? 1 : 0;

    const count = Math.max(40, Math.min(260, Math.round(numParam(params, 'barCount', 180))));
    const fracture = clamp01(numParam(params, 'fracture', 0.78));
    const punch = Math.max(0.2, Math.min(1.5, numParam(params, 'zoomPunch', 1)));
    const pulse = Math.min(1.5, energy * 0.45 + bass * 0.35 + kick * 0.65 + crossingLevel * 0.55 + active * 0.35);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const minSide = Math.min(width, height);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    const background = ctx.createRadialGradient(cx, cy, 0, cx, cy, minSide * 0.8);
    background.addColorStop(0, color(1));
    background.addColorStop(0.18, color(0));
    background.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.12 + pulse * 0.08;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const zoom = 1 + pulse * 0.035 * punch + active * 0.045 * punch + Math.max(0, Math.sin(time * 31)) * kick * 0.018;
    ctx.translate(cx, cy);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -cy);

    for (let i = 0; i < count; i++) {
      const ring = i % RING_COUNT;
      const index = Math.floor(i / RING_COUNT);
      const ratio = index / Math.max(1, Math.ceil(count / RING_COUNT));
      const seed = Math.abs(Math.sin(i * 91.173 + Math.floor(time * 9) * 17.31));
      const sync = Math.sin(time * (9 + ring * 1.7) + index * 0.73);
      const gate = seed > fracture * 0.72 || sync > 0.35 || active > 0;
      if (!gate) continue;

      const angle = ratio * Math.PI * 2 + time * (0.08 + ring * 0.025) * (ring % 2 ? -1 : 1);
      const rx = width * (0.105 + ring * 0.083);
      const ry = height * (0.11 + ring * 0.075);
      const offset = (seed - 0.5) * fracture * minSide * 0.035 * (0.4 + pulse);
      const x = cx + Math.cos(angle) * (rx + offset);
      const y = cy + Math.sin(angle) * (ry + offset * 0.7);
      const tangentX = -Math.sin(angle);
      const tangentY = Math.cos(angle);
      const radialX = Math.cos(angle);
      const radialY = Math.sin(angle);
      const length = width * (0.017 + seed * 0.018) * (1 + pulse * 0.75);
      const thickness = minSide * (0.004 + seed * 0.006) * (1 + pulse * 0.7);
      const skew = (seed - 0.5) * length * 0.45;
      const ax = x - tangentX * length * 0.5 + radialX * skew;
      const ay = y - tangentY * length * 0.5 + radialY * skew;
      const bx = x + tangentX * length * 0.5 + radialX * skew;
      const by = y + tangentY * length * 0.5 + radialY * skew;
      const c1x = bx + radialX * thickness;
      const c1y = by + radialY * thickness;
      const d1x = ax + radialX * thickness;
      const d1y = ay + radialY * thickness;

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(c1x, c1y);
      ctx.lineTo(d1x, d1y);
      ctx.closePath();

      const bright = seed > 0.89 || (active === 1 && i % 13 === 0) || (kick > 0.7 && i % 19 === 0);
      ctx.globalAlpha = (bright ? 0.82 : 0.28 + seed * 0.48) * (0.75 + pulse * 0.18);
      ctx.fillStyle = bright ? color(3) : color(1 + (ring % 2));
      if (bright) {
        ctx.shadowColor = color(2);
        ctx.shadowBlur = minSide * 0.018;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fill();

      if (bright && seed > 0.96) {
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = color(3);
        ctx.lineWidth = minSide * 0.002;
        ctx.beginPath();
        ctx.moveTo(ax - radialX * thickness * 1.5, ay - radialY * thickness * 1.5);
        ctx.lineTo(c1x + radialX * thickness * 2, c1y + radialY * thickness * 2);
        ctx.stroke();
      }
    }
    ctx.shadowBlur = 0;

    for (let j = 0; j < RAY_COUNT; j++) {
      const raySeed = Math.abs(Math.sin(j * 28.47 + Math.floor(time * 12) * 4.1));
      const rayAngle = raySeed * Math.PI * 2 + time * 0.3;
      const inner = minSide * (0.08 + raySeed * 0.1);
      const outer = minSide * (0.25 + raySeed * 0.48) * (1 + pulse * 0.08);
      const x1 = cx + Math.cos(rayAngle) * inner;
      const y1 = cy + Math.sin(rayAngle) * inner;
      const x2 = cx + Math.cos(rayAngle) * outer;
      const y2 = cy + Math.sin(rayAngle) * outer;

      ctx.globalAlpha = (raySeed > 0.84 ? 0.55 : 0.16) * (0.5 + pulse * 0.45);
      ctx.strokeStyle = raySeed > 0.9 ? color(3) : color(2);
      ctx.lineWidth = minSide * (raySeed > 0.9 ? 0.004 : 0.0015);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.restore();

    if (active || kick > 0.82) {
      ctx.globalAlpha = Math.min(0.3, 0.08 + pulse * 0.1);
      ctx.fillStyle = color(3);
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }
}

export const ringFractureEffectDefinition = {
  ctor: RingFractureEffect,
  icon: '◍',
  label: { en: 'Ring Fracture', ru: 'Раскол колец' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.15, trebleBoost: 0.95, speed: 1.05 },
  defaultPalette: ['#040301', '#d4af37', '#8f6b1a', '#ffffff'],
  params: {
    barCount: {
      type: 'number',
      label: { en: 'Fracture Bars', ru: 'Кол-во осколков' },
      default: 180,
      min: 80,
      max: 240,
      step: 10,
    },
    fracture: {
      type: 'number',
      label: { en: 'Fracture Amount', ru: 'Сила раскола' },
      default: 0.78,
      min: 0.2,
      max: 1,
      step: 0.02,
    },
    zoomPunch: {
      type: 'number',
      label: { en: 'Zoom Punch', ru: 'Толчок зума' },
      default: 1,
      min: 0.4,
      max: 1.5,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
