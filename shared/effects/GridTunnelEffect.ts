import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

// Same pseudo-3D principle as StarfieldEffect: every ring lives at a depth `z` (1 = far,
// ~0 = past camera) in a normalised [-1..1] direction space, projected with a perspective
// divide (unit / z) at draw time. Instead of independent particles, rings are evenly spaced
// slots on an infinite conveyor (`distance` mod 1), so consecutive rings stay adjacent and
// the rail lines between them read as a continuous cell grid rather than random points.

type Shape = 'square' | 'circle';

const TWO_PI = Math.PI * 2;
// Far plane is well beyond the frame so the tunnel visibly converges to a small vanishing
// point instead of a square that just about touches the frame edge. Rings are spaced
// geometrically (constant z *ratio* per ring, not constant z *difference*) so their on-screen
// size shrinks by a steady factor each step — a linear z spacing under 1/z projection bunches
// almost all rings near the far end and looks flat there.
const Z_FAR = 6;
const Z_NEAR = 0.05;
const DEPTH_RATIO = Z_FAR / Z_NEAR;
const BASE_RATE = 0.35; // ring-slots/sec at baseSpeed=1, no audio boost

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function wrap01(v: number): number {
  const r = v % 1;
  return r < 0 ? r + 1 : r;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

function toShape(value: unknown): Shape {
  return value === 'circle' ? 'circle' : 'square';
}

/**
 * Unit-radius point on the tunnel cross-section boundary at arc-length fraction `t` (0..1).
 * For the square, points are walked evenly around the 4 straight edges (not by angle), so
 * consecutive points stay evenly spaced along every wall — otherwise angle-based placement
 * bunches points near the corners and the rails fan out into a starburst instead of a grid.
 */
function perimeterPoint(shape: Shape, t: number): { x: number; y: number } {
  if (shape === 'circle') {
    const a = t * TWO_PI;
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  const side = Math.floor(t * 4);
  const u = t * 4 - side; // 0..1 progress along this side
  switch (side) {
    case 0: return { x: -1 + 2 * u, y: -1 }; // top edge, left -> right
    case 1: return { x: 1, y: -1 + 2 * u }; // right edge, top -> bottom
    case 2: return { x: 1 - 2 * u, y: 1 }; // bottom edge, right -> left
    default: return { x: -1, y: 1 - 2 * u }; // left edge, bottom -> top
  }
}

/** Rotate a unit point by `angle` radians (used for the optional tunnel twist). */
function rotatePoint(p: { x: number; y: number }, angle: number): { x: number; y: number } {
  if (angle === 0) return p;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function strokePolygon(ctx: Ctx2D, pts: Array<{ x: number; y: number }>): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.stroke();
}

export class GridTunnelEffect extends BaseEffect {
  readonly name = 'Grid Tunnel';

  private distance = 0; // 0..1, fraction of one ring-slot travelled
  private twistAngle = 0;
  private prevActive = false;
  private warpAmt = 0; // decaying hyperspace-jump boost, 0..1

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      shape: toShape(params.shape),
      cellsAround: clamp(Math.round(numParam(params, 'cellsAround', 12) / 4) * 4, 4, 32),
      ringCount: clamp(Math.round(numParam(params, 'ringCount', 16)), 6, 40),
      baseSpeed: clamp(numParam(params, 'baseSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.8), 0, 2),
      warpOnHits: typeof params.warpOnHits === 'boolean' ? params.warpOnHits : true,
      warpStrength: clamp(numParam(params, 'warpStrength', 2.5), 1, 6),
      twist: typeof params.twist === 'boolean' ? params.twist : false,
      twistSpeed: clamp(numParam(params, 'twistSpeed', 0.3), -2, 2),
      lineWidth: clamp(numParam(params, 'lineWidth', 1), 0.3, 3),
      glow: clamp(numParam(params, 'glow', 1), 0, 3),
    };
  }

  private step(dt: number, data: AudioData, p: ReturnType<GridTunnelEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.warpOnHits && active && !this.prevActive) this.warpAmt = 1;
    this.prevActive = active;
    this.warpAmt *= Math.exp(-2.2 * dt);

    const audioMul = clamp(1 + ((data.energySmoothed ?? 0) - 0.3) * p.audioSpeedBoost, 0.3, 3);
    const warpMul = 1 + this.warpAmt * (p.warpStrength - 1);
    const rate = p.baseSpeed * BASE_RATE * audioMul * warpMul;

    this.distance = wrap01(this.distance + rate * dt);
    if (p.twist) {
      this.twistAngle = wrap01((this.twistAngle / TWO_PI) + p.twistSpeed * dt) * TWO_PI;
    } else {
      this.twistAngle = 0;
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      distance: this.distance,
      twistAngle: this.twistAngle,
      prevActive: this.prevActive,
      warpAmt: this.warpAmt,
    };
  }

  override setState(state: EffectState): void {
    if (typeof state.distance === 'number') this.distance = wrap01(state.distance);
    if (typeof state.twistAngle === 'number') this.twistAngle = state.twistAngle;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.warpAmt === 'number') this.warpAmt = clamp01(state.warpAmt);
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, p);

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const projectionScale = minDim * 0.5;
    const resScale = minDim / 1080;
    const fallback = '#7fe8ff';
    const N = p.cellsAround;

    const unit = new Array<{ x: number; y: number }>(N);
    for (let i = 0; i < N; i++) {
      unit[i] = rotatePoint(perimeterPoint(p.shape, i / N), this.twistAngle);
    }

    const rings: Array<{ frac: number; z: number; j: number }> = [];
    for (let j = 0; j < p.ringCount; j++) {
      const frac = wrap01(j / p.ringCount - this.distance);
      rings.push({ frac, z: Z_NEAR * Math.pow(DEPTH_RATIO, frac), j });
    }
    rings.sort((a, b) => b.z - a.z); // farthest first, so rail neighbours stay physically adjacent

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    let prevPts: Array<{ x: number; y: number }> | null = null;

    for (const ring of rings) {
      const proximity = clamp01(1 - ring.frac);
      const invZ = 1 / Math.max(ring.z, 0.02);
      const pts = unit.map((u) => ({
        x: cx + u.x * invZ * projectionScale,
        y: cy + u.y * invZ * projectionScale,
      }));
      const color = getPaletteColor(palette, ring.j, fallback);
      const alpha = clamp(0.25 + proximity * 0.65, 0, 1);
      const lineW = Math.max(1.1, p.lineWidth * (0.85 + proximity * 0.9) * resScale);

      if (p.glow > 0) {
        ctx.strokeStyle = toRgba(color, alpha * 0.3 * p.glow);
        ctx.lineWidth = lineW * (2 + p.glow);
        strokePolygon(ctx, pts);
      }
      ctx.strokeStyle = toRgba(color, alpha);
      ctx.lineWidth = lineW;
      strokePolygon(ctx, pts);

      if (prevPts) {
        ctx.strokeStyle = toRgba(color, alpha * 0.8);
        ctx.lineWidth = Math.max(1, lineW * 0.85);
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          ctx.moveTo(prevPts[i].x, prevPts[i].y);
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      }

      prevPts = pts;
    }

    ctx.restore();
  }
}

export const gridTunnelEffectDefinition = {
  ctor: GridTunnelEffect,
  icon: '▦',
  label: { en: 'Grid Tunnel', ru: 'Тоннель-сетка' },
  category: 'perspective',
  fullscreen: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 0.7, speed: 1.0 },
  stateful: true,
  params: {
    shape: {
      type: 'select',
      label: { en: 'Shape', ru: 'Форма' },
      default: 'square',
      options: [
        { value: 'square', label: { en: 'Square grid', ru: 'Квадратная сетка' } },
        { value: 'circle', label: { en: 'Circular grid', ru: 'Круглая сетка' } },
      ],
    },
    cellsAround: {
      type: 'number',
      label: { en: 'Grid density', ru: 'Плотность сетки' },
      default: 12,
      min: 4,
      max: 32,
      step: 4,
    },
    ringCount: {
      type: 'number',
      label: { en: 'Rings', ru: 'Колец' },
      default: 16,
      min: 6,
      max: 40,
      step: 1,
    },
    baseSpeed: {
      type: 'number',
      label: { en: 'Cruise speed', ru: 'Крейсерская скорость' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    audioSpeedBoost: {
      type: 'number',
      label: { en: 'Speed (audio)', ru: 'Скорость (аудио)' },
      default: 0.8,
      min: 0,
      max: 2,
      step: 0.05,
    },
    warpOnHits: {
      type: 'boolean',
      label: { en: 'Warp jump on hits', ru: 'Прыжок на ударах' },
      default: true,
    },
    warpStrength: {
      type: 'number',
      label: { en: 'Warp strength', ru: 'Сила прыжка' },
      default: 2.5,
      min: 1,
      max: 6,
      step: 0.1,
    },
    twist: {
      type: 'boolean',
      label: { en: 'Rotate tunnel', ru: 'Вращать тоннель' },
      default: false,
    },
    twistSpeed: {
      type: 'number',
      label: { en: 'Twist speed', ru: 'Скорость закручивания' },
      default: 0.3,
      min: -2,
      max: 2,
      step: 0.05,
      visibleWhen: { field: 'twist', equals: true },
    },
    lineWidth: {
      type: 'number',
      label: { en: 'Line width', ru: 'Толщина линий' },
      default: 1,
      min: 0.3,
      max: 3,
      step: 0.05,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
