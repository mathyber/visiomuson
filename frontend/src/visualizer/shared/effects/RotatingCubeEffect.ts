import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
import { resolveCrossings } from '../renderUtils.js';

type Point3 = { x: number; y: number; z: number };
type Face = readonly [number, number, number, number];

const CUBE_CORNERS: readonly [number, number, number][] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];

const CUBE_FACES: readonly Face[] = [
  [0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1],
  [3, 2, 6, 7], [1, 5, 6, 2], [0, 3, 7, 4],
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Shared per-frame values every helper below reads; avoids threading a dozen params through each call. */
interface CubeFrame {
  ctx: Ctx2D;
  palette: string[];
  centerX: number;
  centerY: number;
  height: number;
  energy: number;
  pulse: number;
  rx: number;
  ry: number;
  rz: number;
  /** Reused vertex buffer for drawCube — avoids 8 object allocations per cube per frame. */
  scratch: Point3[];
}

type RotationBasis = { cy: number; sy: number; cp: number; sp: number; cr: number; sr: number };

function pickColor(palette: string[], index: number): string {
  if (palette.length === 0) return 'rgba(255,255,255,1)';
  let normalized = Math.floor(index) % palette.length;
  if (normalized < 0) normalized += palette.length;
  return palette[normalized];
}

/** rx/ry/rz + localPhase are the same for all 8 corners of a cube, so the rotation matrix only
 * needs computing once per drawCube call, not once per vertex. */
function computeRotationBasis(frame: CubeFrame, localPhase: number): RotationBasis {
  const ax = frame.rx + localPhase * 0.11;
  const ay = frame.ry - localPhase * 0.17;
  const az = frame.rz + localPhase * 0.07;
  return {
    cy: Math.cos(ax), sy: Math.sin(ax),
    cp: Math.cos(ay), sp: Math.sin(ay),
    cr: Math.cos(az), sr: Math.sin(az),
  };
}

function projectVertex(out: Point3, frame: CubeFrame, basis: RotationBasis, x: number, y: number, z: number, size: number): void {
  const { cy, sy, cp, sp, cr, sr } = basis;

  const y1 = y * cy - z * sy;
  const z1 = y * sy + z * cy;
  const x2 = x * cp + z1 * sp;
  const z2 = -x * sp + z1 * cp;
  const x3 = x2 * cr - y1 * sr;
  const y3 = x2 * sr + y1 * cr;

  const depth = 1.15 + z2 * 0.31;
  out.x = frame.centerX + (x3 * size) / depth;
  out.y = frame.centerY + (y3 * size) / depth;
  out.z = z2;
}

function drawCube(frame: CubeFrame, size: number, localPhase: number, alpha: number, glow: number): void {
  const { ctx } = frame;
  const basis = computeRotationBasis(frame, localPhase);
  const vertices = frame.scratch;
  for (let i = 0; i < CUBE_CORNERS.length; i++) {
    const [x, y, z] = CUBE_CORNERS[i];
    projectVertex(vertices[i], frame, basis, x, y, z, size);
  }

  ctx.globalAlpha = alpha;
  ctx.shadowColor = pickColor(frame.palette, localPhase + 12);
  ctx.shadowBlur = glow;

  for (let f = 0; f < CUBE_FACES.length; f++) {
    const face = CUBE_FACES[f];
    const a = vertices[face[0]];
    const b = vertices[face[1]];
    const c = vertices[face[2]];
    const d = vertices[face[3]];

    const gradient = ctx.createLinearGradient(a.x, a.y, c.x, c.y);
    gradient.addColorStop(0, pickColor(frame.palette, f + localPhase + 1));
    gradient.addColorStop(0.55, pickColor(frame.palette, f + localPhase + 2));
    gradient.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = pickColor(frame.palette, f + localPhase + 3);
    ctx.lineWidth = frame.height * (0.0011 + frame.energy * 0.0012);
    ctx.stroke();
  }

  ctx.globalAlpha = alpha * 1.35;
  ctx.strokeStyle = pickColor(frame.palette, localPhase + 4);
  ctx.lineWidth = frame.height * (0.002 + frame.pulse * 0.0025);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const face of CUBE_FACES) {
    for (let q = 0; q < 4; q++) {
      const p = vertices[face[q]];
      const n = vertices[face[(q + 1) % 4]];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(n.x, n.y);
    }
  }
  ctx.stroke();

  ctx.globalAlpha = alpha * 0.7;
  ctx.strokeStyle = pickColor(frame.palette, localPhase + 5);
  ctx.lineWidth = frame.height * 0.0008;
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  ctx.lineTo(vertices[6].x, vertices[6].y);
  ctx.moveTo(vertices[1].x, vertices[1].y);
  ctx.lineTo(vertices[7].x, vertices[7].y);
  ctx.moveTo(vertices[2].x, vertices[2].y);
  ctx.lineTo(vertices[4].x, vertices[4].y);
  ctx.stroke();
}

function drawBackgroundGrid(ctx: Ctx2D, width: number, height: number, centerX: number, centerY: number, color: string, energy: number): void {
  ctx.globalAlpha = 0.12 + energy * 0.1;
  ctx.strokeStyle = color;
  ctx.lineWidth = height * 0.0007;
  ctx.setLineDash([width * 0.012, width * 0.018]);

  for (let g = -5; g <= 5; g++) {
    const gy = centerY + g * height * 0.075;
    ctx.beginPath();
    ctx.moveTo(0, gy + g * width * 0.018);
    ctx.lineTo(width, gy - g * width * 0.018);
    ctx.stroke();
  }
  for (let h = -5; h <= 5; h++) {
    const gx = centerX + h * width * 0.075;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx + h * height * 0.018, height);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export class RotatingCubeEffect extends BaseEffect {
  readonly name = 'Rotating Cube';

  private elapsedSec = 0;
  private phaseAccum = 0;
  private readonly scratch: Point3[] = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0 }));

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const minimum = Math.min(width, height);
    const energy = clamp01(data.energy || 0);
    const bass = clamp01(data.bass || 0);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const pulse = clamp01(crossingLevel) + (crossingActive ? 0.35 : 0);

    const speed = typeof params.rotationSpeed === 'number' ? params.rotationSpeed : 1;
    const scale = typeof params.cubeScale === 'number' ? params.cubeScale : 0.32;
    const layers = Math.max(1, Math.min(8, Math.floor(typeof params.trails === 'number' ? params.trails : 5)));

    const centerX = width * 0.5;
    const centerY = height * 0.5;

    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    this.elapsedSec += dt;
    const time = this.elapsedSec;

    // Accumulate the rotation angle frame-by-frame (angularVelocity * dt) instead of multiplying
    // the ever-growing elapsed-time clock by the instantaneous (noisy) energy reading — that
    // multiplication used to make identical per-frame audio jitter produce a bigger phase jump
    // the longer playback ran, so rotation looked calm early on and increasingly frantic later.
    const angularVelocity = 0.7 + speed * 1.5 + energy * 1.2;
    this.phaseAccum += angularVelocity * dt;
    const phase = this.phaseAccum + bass * 0.7;
    const frame: CubeFrame = {
      ctx,
      palette,
      centerX,
      centerY,
      height,
      energy,
      pulse,
      rx: phase * 0.71 + Math.sin(time * 0.43) * 0.22,
      ry: phase * 0.93 + Math.sin(time * 0.31) * 0.17,
      rz: phase * 0.48,
      scratch: this.scratch,
    };

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawBackgroundGrid(ctx, width, height, centerX, centerY, pickColor(palette, 0), energy);

    for (let t = layers; t >= 1; t--) {
      const trailPhase = -t * 0.16;
      // No shadowBlur on trails: at alpha 0.045-0.086 the glow is imperceptible, but the blur
      // rasterization pass is one of the most expensive Canvas2D operations — skip it here.
      drawCube(frame, minimum * scale * (1 + t * 0.035 + energy * 0.06), trailPhase, 0.045 + (layers - t) * 0.008, 0);
    }
    drawCube(frame, minimum * scale * (1 + pulse * 0.08), 0, 0.2 + energy * 0.16 + pulse * 0.12, height * (0.02 + pulse * 0.025));

    ctx.globalAlpha = 0.28 + pulse * 0.35;
    ctx.strokeStyle = pickColor(palette, 1);
    ctx.lineWidth = height * 0.001;
    ctx.beginPath();
    ctx.moveTo(width * 0.08, centerY);
    ctx.lineTo(width * 0.92, centerY);
    ctx.moveTo(centerX, height * 0.08);
    ctx.lineTo(centerX, height * 0.92);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

export const rotatingCubeEffectDefinition = {
  ctor: RotatingCubeEffect,
  icon: '⬡',
  label: { en: 'Rotating Cube', ru: 'Вращающийся куб' },
  category: 'perspective',
  audioBias: { bassBoost: 1.2, trebleBoost: 0.4, speed: 1.0 },
  params: {
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation Speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0.1,
      max: 2,
      step: 0.1,
    },
    cubeScale: {
      type: 'number',
      label: { en: 'Cube Scale', ru: 'Размер куба' },
      default: 0.32,
      min: 0.15,
      max: 0.5,
      step: 0.01,
    },
    trails: {
      type: 'number',
      label: { en: 'Motion Trails', ru: 'Шлейф движения' },
      default: 5,
      min: 1,
      max: 8,
      step: 1,
    },
  },
} satisfies EffectDefinition;
