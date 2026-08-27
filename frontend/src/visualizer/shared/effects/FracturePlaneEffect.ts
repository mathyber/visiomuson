import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

const COLUMNS = 12;

/**
 * A glowing plane that cracks into a grid of angular two-triangle shards, each split re-rolled
 * every frame from its index (not stored state), with rapid zoom-punches and electric edge glow
 * on every kick/snare/onset/crossing hit. Originally an AI-generated custom effect, promoted to a
 * regular registered effect.
 */
export class FracturePlaneEffect extends BaseEffect {
  readonly name = 'Fracture Plane';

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

    const minSize = Math.min(width, height);
    const count = Math.max(12, Math.round(numParam(params, 'shardCount', 96)));
    const rows = Math.ceil(count / COLUMNS);
    const fracture = clamp01(numParam(params, 'fracture', 0.16));
    const edgeWidth = Math.max(0.001, numParam(params, 'edgeWidth', 0.012));

    const { active: crossingActive, level: crossingLevel } = resolveCrossings(
      data,
      (params.crossingSources as number[] | undefined) ?? [],
    );
    let pulse = clamp01(crossingLevel * 1.25 + data.kick * 0.7 + data.snare * 0.45 + data.onsetStrength * 0.35);
    if (crossingActive) pulse = Math.max(pulse, 0.9);

    const zoom = 1 + pulse * 0.2 + Math.sin(time * 13.5) * 0.018 + Math.sin(time * 4.1) * 0.012;

    const planeGradient = ctx.createLinearGradient(0, 0, width, height);
    planeGradient.addColorStop(0, color(4));
    planeGradient.addColorStop(0.32, color(0));
    planeGradient.addColorStop(0.68, color(1));
    planeGradient.addColorStop(1, color(4));

    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(zoom, zoom);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = planeGradient;
    ctx.beginPath();
    ctx.moveTo(-width * 0.58, -height * 0.47);
    ctx.lineTo(width * 0.54, -height * 0.56);
    ctx.lineTo(width * 0.62, height * 0.45);
    ctx.lineTo(-width * 0.53, height * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.28 + pulse * 0.2;
    ctx.strokeStyle = color(2);
    ctx.lineWidth = minSize * edgeWidth * 1.8;
    ctx.shadowColor = color(3);
    ctx.shadowBlur = minSize * 0.025;
    ctx.beginPath();
    ctx.moveTo(-width * 0.58, -height * 0.47);
    ctx.lineTo(width * 0.54, -height * 0.56);
    ctx.lineTo(width * 0.62, height * 0.45);
    ctx.lineTo(-width * 0.53, height * 0.56);
    ctx.closePath();
    ctx.stroke();
    ctx.shadowBlur = 0;

    const cellWidth = (width * 1.12) / COLUMNS;
    const cellHeight = (height * 1.12) / rows;
    const fractureAmount = fracture * (0.18 + pulse * 1.15);

    for (let i = 0; i < count; i++) {
      const column = i % COLUMNS;
      const row = Math.floor(i / COLUMNS);
      const centerX = -width * 0.56 + (column + 0.5) * cellWidth;
      const centerY = -height * 0.56 + (row + 0.5) * cellHeight;
      const wobbleX = Math.sin(i * 8.173 + time * 3.1) * cellWidth * 0.13;
      const wobbleY = Math.cos(i * 6.291 - time * 2.4) * cellHeight * 0.13;
      const left = -cellWidth * 0.5 + Math.sin(i * 2.7) * cellWidth * 0.12;
      const right = cellWidth * 0.5 + Math.cos(i * 4.3) * cellWidth * 0.12;
      const top = -cellHeight * 0.5 + Math.cos(i * 3.9) * cellHeight * 0.12;
      const bottom = cellHeight * 0.5 + Math.sin(i * 5.2) * cellHeight * 0.12;
      const diagonal = (i + row) % 2;
      const shardX = centerX + wobbleX + Math.sin(i * 1.71 + time * 5.5) * width * fractureAmount * 0.025;
      const shardY = centerY + wobbleY + Math.cos(i * 1.37 - time * 4.8) * height * fractureAmount * 0.025;
      const angle = Math.sin(i * 3.17 + time * 2.8) * fractureAmount * 0.06;
      const splitX = (left + right) * 0.5 + Math.sin(i * 7.1) * cellWidth * 0.18;
      const splitY = (top + bottom) * 0.5 + Math.cos(i * 5.7) * cellHeight * 0.18;

      const gradient = ctx.createLinearGradient(left, top, right, bottom);
      gradient.addColorStop(0, color(i + 1));
      gradient.addColorStop(0.46, color(i));
      gradient.addColorStop(1, color(4));

      ctx.save();
      ctx.translate(shardX, shardY);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.52 + pulse * 0.3;
      ctx.fillStyle = gradient;
      ctx.strokeStyle = color(2);
      ctx.lineWidth = minSize * edgeWidth * (0.65 + pulse * 0.9);
      ctx.lineJoin = 'miter';
      ctx.shadowColor = color(2);
      ctx.shadowBlur = minSize * (0.012 + pulse * 0.018);

      ctx.beginPath();
      if (diagonal === 0) {
        ctx.moveTo(left, top);
        ctx.lineTo(splitX, splitY);
        ctx.lineTo(left, bottom);
        ctx.closePath();
      } else {
        ctx.moveTo(left, top);
        ctx.lineTo(right, top);
        ctx.lineTo(splitX, splitY);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      if (diagonal === 0) {
        ctx.moveTo(splitX, splitY);
        ctx.lineTo(right, top);
        ctx.lineTo(right, bottom);
        ctx.closePath();
      } else {
        ctx.moveTo(splitX, splitY);
        ctx.lineTo(right, bottom);
        ctx.lineTo(left, bottom);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.globalAlpha = 0.7 + pulse * 0.25;
      ctx.strokeStyle = color(3);
      ctx.lineWidth = minSize * edgeWidth * 0.42;
      ctx.beginPath();
      ctx.moveTo(splitX, splitY);
      if (diagonal === 0) ctx.lineTo(right, top);
      else ctx.lineTo(left, top);
      ctx.stroke();

      ctx.restore();
    }

    ctx.globalAlpha = 0.35 + pulse * 0.45;
    ctx.strokeStyle = color(3);
    ctx.lineWidth = minSize * edgeWidth * 0.55;
    ctx.setLineDash([minSize * 0.006, minSize * 0.012]);
    ctx.lineDashOffset = -time * minSize * 0.12;
    ctx.beginPath();
    ctx.moveTo(-width * 0.56, -height * 0.56);
    ctx.lineTo(width * 0.56, height * 0.56);
    ctx.moveTo(width * 0.56, -height * 0.56);
    ctx.lineTo(-width * 0.56, height * 0.56);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }
}

export const fracturePlaneEffectDefinition = {
  ctor: FracturePlaneEffect,
  icon: '◺',
  label: { en: 'Fracture Plane', ru: 'Раскол плоскости' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.05, speed: 1.0 },
  defaultPalette: ['#8a0000', '#ff1a1a', '#00d4ff', '#66e0ff', '#050008'],
  params: {
    shardCount: {
      type: 'number',
      label: { en: 'Shard Count', ru: 'Кол-во осколков' },
      default: 96,
      min: 36,
      max: 128,
      step: 4,
    },
    fracture: {
      type: 'number',
      label: { en: 'Fracture Intensity', ru: 'Интенсивность раскола' },
      default: 0.16,
      min: 0.03,
      max: 0.35,
      step: 0.01,
    },
    edgeWidth: {
      type: 'number',
      label: { en: 'Electric Edge Width', ru: 'Толщина электро-края' },
      default: 0.012,
      min: 0.003,
      max: 0.025,
      step: 0.001,
    },
  },
} satisfies EffectDefinition;
