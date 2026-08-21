import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const CUBE_COUNT = 50;
const FOV = 300;
const SPEED = 2;

type Point2 = { x: number; y: number };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function project(x: number, y: number, z: number, width: number, height: number): Point2 {
  const scale = FOV / (FOV + z);
  return { x: width / 2 + x * scale, y: height / 2 + y * scale };
}

function drawCube(ctx: Ctx2D, width: number, height: number, x: number, y: number, z: number, s: number, color: string, lineWidth: number): void {
  const hs = s / 2;
  const corners: [number, number, number][] = [
    [-hs, -hs, -hs], [hs, -hs, -hs], [hs, hs, -hs], [-hs, hs, -hs],
    [-hs, -hs, hs], [hs, -hs, hs], [hs, hs, hs], [-hs, hs, hs],
  ];
  const p = corners.map(([cx, cy, cz]) => project(x + cx, y + cy, z + cz, width, height));

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();

  // Back face.
  ctx.moveTo(p[0].x, p[0].y);
  ctx.lineTo(p[1].x, p[1].y);
  ctx.lineTo(p[2].x, p[2].y);
  ctx.lineTo(p[3].x, p[3].y);
  ctx.lineTo(p[0].x, p[0].y);

  // Front face.
  ctx.moveTo(p[4].x, p[4].y);
  ctx.lineTo(p[5].x, p[5].y);
  ctx.lineTo(p[6].x, p[6].y);
  ctx.lineTo(p[7].x, p[7].y);
  ctx.lineTo(p[4].x, p[4].y);

  // Connecting edges.
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(p[i].x, p[i].y);
    ctx.lineTo(p[i + 4].x, p[i + 4].y);
  }

  ctx.stroke();
}

export class FlyingCubesEffect extends BaseEffect {
  readonly name = 'Flying Cubes';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const lineWidth = typeof params.lineWidth === 'number' ? params.lineWidth : 1;
    const reactivity = typeof params.reactivity === 'number' ? params.reactivity : 1;
    // The projection maps world-space x/y/size directly to screen pixels (project()'s `scale`
    // factor is dimensionless), so a fixed world-space radius/size collapses to a tiny cluster
    // near center at 4K and overflows at 360p unless scaled by resolution here.
    const resScale = Math.min(width, height) / 1080;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;
    const paletteLength = Math.max(1, palette.length);

    for (let i = 0; i < CUBE_COUNT; i++) {
      // Position cubes along the z axis from far to near, looping.
      const progress = ((time * SPEED) + i / CUBE_COUNT) % 1;
      const z = -FOV + progress * (FOV + 100);

      // Spiral x/y position, modulated by a slow sine wobble.
      const angle = (i / CUBE_COUNT) * Math.PI * 2 + time;
      const radius = (100 + 50 * Math.sin(time * 2 + i)) * resScale;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius * 0.6;

      // Cube size modulated by bass, spread across the full 0-1 input range instead of the
      // original ×5-before-clamp (which pinned bassFactor at its 2x ceiling for any bass ≥ 0.4 —
      // most of a typical track — so cubes swelled once early on and then stopped reacting).
      // `reactivity` scales only the audio-driven swing, same idea as CoronaPulseEffect's param.
      const bassFactor = 0.5 + clamp(data.bass || 0, 0, 1) * 1.5 * reactivity;
      const size = 30 * bassFactor * resScale;

      // Fade out cubes near the far and near clipping planes.
      let alpha = 1;
      if (z < -FOV + 20) alpha = (z + FOV) / 20;
      if (z > 80) alpha = (100 - z) / 20;
      alpha = clamp(alpha, 0, 1);

      const color = palette[i % paletteLength] ?? '#00ffff';

      ctx.save();
      ctx.globalAlpha = alpha;
      drawCube(ctx, width, height, x, y, z, size, color, lineWidth * resScale);
      ctx.restore();
    }
  }
}

export const flyingCubesEffectDefinition = {
  ctor: FlyingCubesEffect,
  icon: '⧈',
  label: { en: 'Flying Cubes', ru: 'Летающие кубы' },
  category: 'perspective',
  fullscreen: true,
  audioBias: { bassBoost: 1.3, trebleBoost: 0.6, speed: 1.0 },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина линий' },
      default: 1,
      min: 0.5,
      max: 5,
      step: 0.5,
    },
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
