import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * A bright core exploding into angular glass shards with hard strobe flashes on peaks, then
 * snapping the fragments into a fractured grid. Originally an AI-generated custom effect,
 * promoted to a regular registered effect.
 */
export class ShardBurstEffect extends BaseEffect {
  readonly name = 'Shard Burst';

  private elapsedSec = 0;

  tick(data: AudioData): void {
    this.elapsedSec += data.deltaTime;
  }

  getState(): EffectState {
    return { elapsedSec: this.elapsedSec };
  }

  setState(state: EffectState): void {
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

    const fragmentCount = Math.max(12, Math.floor(typeof params.fragmentCount === 'number' ? params.fragmentCount : 96));
    const gridDensityParam = Math.max(6, Math.floor(typeof params.gridDensity === 'number' ? params.gridDensity : 14));
    const strobeAmount = typeof params.strobe === 'number' ? params.strobe : 0.9;

    const shortest = Math.min(width, height);
    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[i % paletteLength] ?? '#ffffff';

    const energy = clamp01(data.energy);
    const kick = clamp01(data.kick);
    const onset = clamp01(data.onsetStrength);
    const { active: crossingActiveBool, level: crossingLevelRaw } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );
    const crossingLevel = clamp01(crossingLevelRaw);
    const crossingActive = crossingActiveBool ? 1 : 0;

    let impact = Math.max(energy * 0.7, kick, onset, crossingLevel) * 0.9 + crossingActive * 0.45;
    impact = clamp01(impact);

    const cycle = (time * 0.62) % 1;
    let explosion = cycle < 0.43 ? 1 - cycle / 0.43 : 0;
    explosion = Math.max(explosion, impact * 0.9);

    let snap = cycle > 0.35 ? Math.min(1, (cycle - 0.35) / 0.4) : 0;
    snap = snap * snap * (3 - 2 * snap);

    const flash = Math.min(1, Math.max(
      crossingActive * strobeAmount,
      impact * strobeAmount * 0.8,
      Math.max(0, Math.sin(time * 34)) * impact * strobeAmount,
    ));

    ctx.save();

    const glow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, shortest * (0.18 + explosion * 0.22));
    glow.addColorStop(0, palette[0] ?? '#ffffff');
    glow.addColorStop(0.18, palette[0] ?? '#ffffff');
    glow.addColorStop(0.48, color(1));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.globalAlpha = 0.2 + explosion * 0.6;
    ctx.fillRect(0, 0, width, height);

    const gridX = Math.max(5, gridDensityParam);
    const gridY = Math.max(4, Math.floor((gridX * height) / Math.max(width, height)));
    const gridProgress = snap;

    for (let i = 0; i < fragmentCount; i++) {
      const fraction = i / fragmentCount;
      const angle = fraction * Math.PI * 2 + Math.sin(i * 17.31) * 0.16 + time * 0.08;
      const wobble = 0.72 + 0.42 * Math.sin(i * 9.17 + time * 2.1);
      const radial = shortest * (0.11 + explosion * (0.22 + 0.22 * wobble));
      const outerX = centerX + Math.cos(angle) * radial;
      const outerY = centerY + Math.sin(angle) * radial;

      const cellX = (i * 7 + Math.floor(i / Math.max(1, gridY))) % gridX;
      const cellY = (i * 11 + Math.floor(i / Math.max(1, gridX))) % gridY;
      const targetX = width * ((cellX + 0.5 + 0.16 * Math.sin(i * 4.2)) / gridX);
      const targetY = height * ((cellY + 0.5 + 0.16 * Math.cos(i * 3.1)) / gridY);

      const anchorX = outerX * (1 - gridProgress) + targetX * gridProgress;
      const anchorY = outerY * (1 - gridProgress) + targetY * gridProgress;

      const tangentX = -Math.sin(angle);
      const tangentY = Math.cos(angle);
      const breadth = shortest * (0.008 + 0.025 * (0.5 + 0.5 * Math.sin(i * 5.7)));
      const inner = shortest * (0.018 + 0.018 * Math.cos(i * 2.7));

      const tipX = centerX + Math.cos(angle) * inner;
      const tipY = centerY + Math.sin(angle) * inner;
      const leftX = anchorX + tangentX * breadth;
      const leftY = anchorY + tangentY * breadth;
      const rightSpread = 0.55 + 0.5 * Math.sin(i * 6.8);
      const rightX = anchorX - tangentX * breadth * rightSpread;
      const rightY = anchorY - tangentY * breadth * rightSpread;
      const skewX = Math.cos(angle + 1.4) * breadth * 1.8;
      const skewY = Math.sin(angle + 1.4) * breadth * 1.8;

      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(leftX, leftY);
      ctx.lineTo(anchorX + skewX, anchorY + skewY);
      ctx.lineTo(rightX, rightY);
      ctx.closePath();
      ctx.fillStyle = color(i + 1);
      ctx.globalAlpha = 0.3 + 0.55 * (1 - snap) + 0.25 * snap;
      ctx.fill();
      ctx.strokeStyle = color(i);
      ctx.lineWidth = shortest * (0.001 + 0.0015 * (1 - snap));
      ctx.globalAlpha = 0.5 + 0.35 * explosion;
      ctx.stroke();

      if (explosion > 0.18) {
        ctx.beginPath();
        ctx.moveTo(centerX + Math.cos(angle) * shortest * 0.08, centerY + Math.sin(angle) * shortest * 0.08);
        ctx.lineTo(
          centerX + Math.cos(angle) * shortest * (0.26 + explosion * 0.32),
          centerY + Math.sin(angle) * shortest * (0.26 + explosion * 0.32),
        );
        ctx.strokeStyle = color(i + 2);
        ctx.lineWidth = shortest * (0.001 + explosion * 0.002);
        ctx.globalAlpha = explosion * (0.22 + 0.28 * (i % 3));
        ctx.stroke();
      }
    }

    if (snap > 0.08) {
      ctx.strokeStyle = palette[palette.length - 1] ?? '#000000';
      ctx.lineWidth = shortest * 0.0025;
      ctx.globalAlpha = snap * 0.9;
      for (let gx = 0; gx <= gridX; gx++) {
        const x = (width * gx) / gridX;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + Math.sin(time * 2 + gx) * shortest * 0.012 * snap, height);
        ctx.stroke();
      }
      for (let gy = 0; gy <= gridY; gy++) {
        const y = (height * gy) / gridY;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y + Math.cos(time * 1.7 + gy) * shortest * 0.012 * snap);
        ctx.stroke();
      }
    }

    const coreSize = shortest * (0.035 + impact * 0.045);
    ctx.beginPath();
    ctx.moveTo(centerX - coreSize, centerY - coreSize * 0.55);
    ctx.lineTo(centerX - coreSize * 0.28, centerY - coreSize);
    ctx.lineTo(centerX + coreSize, centerY - coreSize * 0.42);
    ctx.lineTo(centerX + coreSize * 0.62, centerY + coreSize);
    ctx.lineTo(centerX - coreSize * 0.72, centerY + coreSize * 0.76);
    ctx.closePath();
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.strokeStyle = color(1);
    ctx.lineWidth = shortest * 0.004;
    ctx.stroke();

    if (flash > 0.02) {
      ctx.fillStyle = palette[0] ?? '#ffffff';
      ctx.globalAlpha = flash * 0.48;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();
  }
}

export const shardBurstEffectDefinition = {
  ctor: ShardBurstEffect,
  icon: '⧫',
  label: { en: 'Shard Burst', ru: 'Взрыв осколков' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.1, speed: 1.0 },
  defaultPalette: ['#ffffff', '#8ad9ff', '#1c2a3a', '#050505'],
  params: {
    fragmentCount: {
      type: 'number',
      label: { en: 'Fragment Count', ru: 'Число осколков' },
      default: 96,
      min: 36,
      max: 130,
      step: 1,
    },
    gridDensity: {
      type: 'number',
      label: { en: 'Grid Density', ru: 'Плотность сетки' },
      default: 14,
      min: 6,
      max: 18,
      step: 1,
    },
    strobe: {
      type: 'number',
      label: { en: 'Strobe Intensity', ru: 'Интенсивность стробоскопа' },
      default: 0.9,
      min: 0,
      max: 1.2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
