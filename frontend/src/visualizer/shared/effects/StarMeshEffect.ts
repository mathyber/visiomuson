import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const TWO_PI = Math.PI * 2;
const WAVE_SEGMENTS = 18;
const STAR_POINTS = 5;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

type MeshPoint = { x: number; y: number; row: number; col: number };

/**
 * Flowing sine waves behind a jittering point grid, each node drawn as a rotating five-point
 * star wired to its row/column neighbours. Originally an AI-generated custom effect, promoted to
 * a regular registered effect.
 */
export class StarMeshEffect extends BaseEffect {
  readonly name = 'Star Mesh';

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

    const cols = Math.max(2, Math.round(numParam(params, 'numCols', 22)));
    const rows = Math.max(2, Math.round(numParam(params, 'numRows', 10)));
    const intensity = numParam(params, 'intensity', 1);
    const waveCount = Math.max(1, Math.round(numParam(params, 'waveCount', 5)));
    const shapeScale = numParam(params, 'shapeScale', 1);
    const showWaves = typeof params.showWaves === 'boolean' ? params.showWaves : true;

    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const bass = clamp01(data.bass);
    const mid = clamp01(data.mid);
    const treble = clamp01(data.treble);
    const energy = clamp01(data.energy);
    const { level: crossingLevel } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);

    // Flowing wave lines behind the mesh
    if (showWaves) {
      ctx.lineWidth = 2 + energy * 4;
      for (let l = 0; l < waveCount; l++) {
        ctx.strokeStyle = color(l);
        ctx.globalAlpha = 0.15 + treble * 0.35;
        ctx.beginPath();
        const baseY = height * (0.1 + (l / waveCount) * 0.8);
        ctx.moveTo(0, baseY);
        for (let s = 1; s <= WAVE_SEGMENTS; s++) {
          const x = (s / WAVE_SEGMENTS) * width;
          let y = baseY;
          y += Math.sin(time * (0.7 + l * 0.25) + s * 0.7) * (height * 0.07 * (1 + bass));
          y += Math.sin(time * 2.2 + l * 1.5 + s * 0.35) * (height * 0.035 * mid * intensity);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Jittering point grid
    const points: MeshPoint[] = new Array(rows * cols);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let x = (c / (cols - 1)) * width;
        let y = (r / (rows - 1)) * height;
        const phase = time * 1.4 * intensity + r * 0.35 + c * 0.12;
        x += Math.sin(phase * 1.05) * (mid * height * 0.035 * intensity);
        y += Math.cos(phase * 0.85) * (bass * height * 0.055 * intensity)
          + Math.sin(time * 2.8 + c * 0.5) * (treble * height * 0.018 * intensity);
        points[r * cols + c] = { x, y, row: r, col: c };
      }
    }

    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.5 + energy * 0.4;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      ctx.strokeStyle = color(p.row + Math.floor(time * 1.5));
      if (p.col < cols - 1) {
        const np = points[i + 1];
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(np.x, np.y);
        ctx.stroke();
      }
      if (p.row < rows - 1) {
        const np = points[i + cols];
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(np.x, np.y);
        ctx.stroke();
      }
      if (p.col < cols - 1 && p.row < rows - 1) {
        const np = points[i + cols + 1];
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(np.x, np.y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Star nodes on top of the mesh
    ctx.lineWidth = 1.8;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const size = (2.5 + energy * 7) * shapeScale + crossingLevel * 10 * intensity;
      const colIdx = p.row * 2 + p.col;
      ctx.fillStyle = color(colIdx);
      ctx.strokeStyle = color(colIdx + 3);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(time * 1.1 + p.row * 0.15 + p.col * 0.08);
      ctx.beginPath();
      for (let k = 0; k < STAR_POINTS; k++) {
        const angle = (k * TWO_PI) / STAR_POINTS;
        const sx = Math.cos(angle) * size;
        const sy = Math.sin(angle) * size;
        if (k === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
        const angle2 = angle + Math.PI / STAR_POINTS;
        const rad2 = size * 0.38;
        ctx.lineTo(Math.cos(angle2) * rad2, Math.sin(angle2) * rad2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color(colIdx + 1);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.22, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }
}

export const starMeshEffectDefinition = {
  ctor: StarMeshEffect,
  icon: '✦',
  label: { en: 'Star Mesh', ru: 'Звёздная сетка' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#0f0026', '#3a0066', '#7b00b3', '#00d4ff', '#ff0080', '#ffeb3b'],
  params: {
    numCols: {
      type: 'number',
      label: { en: 'Columns', ru: 'Колонки' },
      default: 22,
      min: 8,
      max: 40,
      step: 2,
    },
    numRows: {
      type: 'number',
      label: { en: 'Rows', ru: 'Строки' },
      default: 10,
      min: 4,
      max: 20,
      step: 1,
    },
    intensity: {
      type: 'number',
      label: { en: 'Intensity', ru: 'Интенсивность' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.1,
    },
    showWaves: {
      type: 'boolean',
      label: { en: 'Background Waves', ru: 'Волны на фоне' },
      default: true,
    },
    waveCount: {
      type: 'number',
      label: { en: 'Wave Layers', ru: 'Слоёв волн' },
      default: 5,
      min: 1,
      max: 10,
      step: 1,
      visibleWhen: { field: 'showWaves', equals: true },
    },
    shapeScale: {
      type: 'number',
      label: { en: 'Star Size', ru: 'Размер звёзд' },
      default: 1,
      min: 0.3,
      max: 2.5,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
