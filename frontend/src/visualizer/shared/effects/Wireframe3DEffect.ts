import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

type Vec3 = { x: number; y: number; z: number };
type Edge = { a: number; b: number; group: number };
type Geometry = { vertices: Vec3[]; edges: Edge[]; maxR: number };
type Shape = 'tetrahedron' | 'cube' | 'octahedron' | 'dodecahedron' | 'icosahedron' | 'helix';

const TWO_PI = Math.PI * 2;
const CAM_DIST = 2.2;
const PHI = (1 + Math.sqrt(5)) / 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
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

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Uniformly scale a vertex set (all raw points must share the same distance from origin). */
function normalizeSet(raw: Vec3[], targetR: number): Vec3[] {
  const norm = Math.hypot(raw[0].x, raw[0].y, raw[0].z) || 1;
  const s = targetR / norm;
  return raw.map((v) => ({ x: v.x * s, y: v.y * s, z: v.z * s }));
}

/**
 * Connects every vertex pair within `tolerance` of the shortest pairwise distance.
 * Works for all 5 regular (Platonic) solids without hardcoding edge index lists —
 * each vertex in a Platonic solid connects only to its nearest neighbours.
 */
function edgesFromNearestNeighbors(vertices: Vec3[], tolerance = 1.05): Edge[] {
  let minDist = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      minDist = Math.min(minDist, dist3(vertices[i], vertices[j]));
    }
  }
  const edges: Edge[] = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (dist3(vertices[i], vertices[j]) < minDist * tolerance) edges.push({ a: i, b: j, group: 0 });
    }
  }
  return edges;
}

function buildTetrahedron(): Geometry {
  const raw: Vec3[] = [
    { x: 1, y: 1, z: 1 }, { x: 1, y: -1, z: -1 }, { x: -1, y: 1, z: -1 }, { x: -1, y: -1, z: 1 },
  ];
  const vertices = normalizeSet(raw, 0.62);
  return { vertices, edges: edgesFromNearestNeighbors(vertices), maxR: 0.62 };
}

function buildCube(): Geometry {
  const raw: Vec3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) raw.push({ x: sx, y: sy, z: sz });
  const vertices = normalizeSet(raw, 0.66);
  return { vertices, edges: edgesFromNearestNeighbors(vertices), maxR: 0.66 };
}

function buildOctahedron(): Geometry {
  const raw: Vec3[] = [
    { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 },
  ];
  const vertices = normalizeSet(raw, 0.7);
  return { vertices, edges: edgesFromNearestNeighbors(vertices), maxR: 0.7 };
}

function buildIcosahedron(): Geometry {
  const raw: Vec3[] = [
    { x: 0, y: 1, z: PHI }, { x: 0, y: -1, z: PHI }, { x: 0, y: 1, z: -PHI }, { x: 0, y: -1, z: -PHI },
    { x: 1, y: PHI, z: 0 }, { x: -1, y: PHI, z: 0 }, { x: 1, y: -PHI, z: 0 }, { x: -1, y: -PHI, z: 0 },
    { x: PHI, y: 0, z: 1 }, { x: -PHI, y: 0, z: 1 }, { x: PHI, y: 0, z: -1 }, { x: -PHI, y: 0, z: -1 },
  ];
  const vertices = normalizeSet(raw, 0.66);
  return { vertices, edges: edgesFromNearestNeighbors(vertices), maxR: 0.66 };
}

function buildDodecahedron(): Geometry {
  const inv = 1 / PHI;
  const raw: Vec3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) raw.push({ x: sx, y: sy, z: sz });
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) raw.push({ x: 0, y: sy * inv, z: sz * PHI });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) raw.push({ x: sx * inv, y: sy * PHI, z: 0 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) raw.push({ x: sx * PHI, y: 0, z: sz * inv });
  const vertices = normalizeSet(raw, 0.66);
  return { vertices, edges: edgesFromNearestNeighbors(vertices), maxR: 0.66 };
}

function buildHelix(): Geometry {
  const N = 48;
  const turns = 2.5;
  const heightSpan = 1.5;
  const radius = 0.4;
  const vertices: Vec3[] = [];

  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const angle = t * TWO_PI * turns;
    vertices.push({ x: Math.cos(angle) * radius, y: (t - 0.5) * heightSpan, z: Math.sin(angle) * radius });
  }
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const angle = t * TWO_PI * turns + Math.PI;
    vertices.push({ x: Math.cos(angle) * radius, y: (t - 0.5) * heightSpan, z: Math.sin(angle) * radius });
  }

  const edges: Edge[] = [];
  for (let i = 0; i < N - 1; i++) {
    edges.push({ a: i, b: i + 1, group: 0 });
    edges.push({ a: N + i, b: N + i + 1, group: 0 });
  }
  for (let i = 0; i < N; i += 4) {
    edges.push({ a: i, b: N + i, group: 1 });
  }
  return { vertices, edges, maxR: Math.hypot(radius, heightSpan / 2) };
}

function buildGeometry(shape: Shape): Geometry {
  switch (shape) {
    case 'tetrahedron': return buildTetrahedron();
    case 'cube': return buildCube();
    case 'octahedron': return buildOctahedron();
    case 'dodecahedron': return buildDodecahedron();
    case 'helix': return buildHelix();
    default: return buildIcosahedron();
  }
}

function toShape(value: unknown): Shape {
  return value === 'tetrahedron' || value === 'cube' || value === 'octahedron'
    || value === 'dodecahedron' || value === 'helix' ? value : 'icosahedron';
}

export class Wireframe3DEffect extends BaseEffect {
  readonly name = 'Wireframe 3D';

  private rotY = 0;
  private wobblePhase = 0;
  private prevActive = false;
  private pulse = 0; // decaying beat-triggered scale kick, 0..1

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      shape: toShape(params.shape),
      rotationSpeed: clamp(numParam(params, 'rotationSpeed', 1), 0.1, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.8), 0, 2),
      tiltAmount: clamp01(numParam(params, 'tiltAmount', 0.4)),
      lineWidth: clamp(numParam(params, 'lineWidth', 1), 0.3, 3),
      glow: clamp(numParam(params, 'glow', 1), 0, 3),
      pulseOnHits: typeof params.pulseOnHits === 'boolean' ? params.pulseOnHits : true,
      pulseStrength: clamp01(numParam(params, 'pulseStrength', 0.18)),
    };
  }

  private step(dt: number, data: AudioData, p: ReturnType<Wireframe3DEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.pulseOnHits && active && !this.prevActive) this.pulse = 1;
    this.prevActive = active;
    this.pulse *= Math.exp(-4 * dt);

    const energy = clamp01(data.energySmoothed ?? 0);
    const spinRate = p.rotationSpeed * (0.35 + energy * p.audioSpeedBoost);
    this.rotY += dt * spinRate;
    this.wobblePhase += dt * 0.5 * p.rotationSpeed;
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      rotY: this.rotY,
      wobblePhase: this.wobblePhase,
      prevActive: this.prevActive,
      pulse: this.pulse,
    };
  }

  override setState(state: EffectState): void {
    if (typeof state.rotY === 'number') this.rotY = state.rotY;
    if (typeof state.wobblePhase === 'number') this.wobblePhase = state.wobblePhase;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.pulse === 'number') this.pulse = clamp01(state.pulse);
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

    const geometry = buildGeometry(p.shape);
    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const resScale = minDim / 1080;
    const scale = minDim * 0.42;
    const fallback = '#9fd8ff';
    const fallbackRung = '#ff8ac6';

    const tiltX = Math.sin(this.wobblePhase) * p.tiltAmount * (Math.PI / 4);
    const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    const cosX = Math.cos(tiltX), sinX = Math.sin(tiltX);
    const pulseScale = 1 + this.pulse * p.pulseStrength;

    const projected = geometry.vertices.map((v) => {
      const sx = v.x * pulseScale, sy = v.y * pulseScale, sz = v.z * pulseScale;
      // Rotate around Y, then tilt around X.
      const x1 = sx * cosY + sz * sinY;
      const z1 = -sx * sinY + sz * cosY;
      const y2 = sy * cosX - z1 * sinX;
      const z2 = sy * sinX + z1 * cosX;

      const zc = z2 + CAM_DIST;
      const persp = CAM_DIST / Math.max(0.2, zc);
      return {
        x: cx + x1 * scale * persp,
        y: cy + y2 * scale * persp,
        depth: zc,
      };
    });

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < geometry.edges.length; i++) {
      const edge = geometry.edges[i];
      const pa = projected[edge.a];
      const pb = projected[edge.b];
      const avgZc = (pa.depth + pb.depth) / 2;
      const proximity = clamp01((CAM_DIST + geometry.maxR - avgZc) / (2 * geometry.maxR));

      const color = edge.group === 1
        ? getPaletteColor(palette, i + Math.floor(palette.length / 2) + 1, fallbackRung)
        : getPaletteColor(palette, i, fallback);
      const coreWidth = Math.max(0.5, p.lineWidth * (0.6 + proximity * 1.2) * resScale);
      const coreAlpha = clamp(0.35 + proximity * 0.55, 0, 0.95);

      if (p.glow > 0) {
        ctx.strokeStyle = toRgba(color, clamp(proximity * 0.25 * p.glow, 0, 0.5));
        ctx.lineWidth = coreWidth * (2.2 + p.glow);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      ctx.strokeStyle = toRgba(color, coreAlpha);
      ctx.lineWidth = coreWidth;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const wireframe3DEffectDefinition = {
  ctor: Wireframe3DEffect,
  icon: '⏣',
  label: { en: 'Wireframe 3D', ru: 'Каркас 3D' },
  category: 'perspective',
  audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
  stateful: true,
  params: {
    shape: {
      type: 'select',
      label: { en: 'Shape', ru: 'Форма' },
      default: 'icosahedron',
      options: [
        { value: 'tetrahedron', label: { en: 'Tetrahedron', ru: 'Тетраэдр' } },
        { value: 'cube', label: { en: 'Cube', ru: 'Куб' } },
        { value: 'octahedron', label: { en: 'Octahedron', ru: 'Октаэдр' } },
        { value: 'dodecahedron', label: { en: 'Dodecahedron', ru: 'Додекаэдр' } },
        { value: 'icosahedron', label: { en: 'Icosahedron', ru: 'Икосаэдр' } },
        { value: 'helix', label: { en: 'DNA Helix', ru: 'Спираль ДНК' } },
      ],
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0.1,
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
    tiltAmount: {
      type: 'number',
      label: { en: 'Tilt wobble', ru: 'Покачивание' },
      default: 0.4,
      min: 0,
      max: 1,
      step: 0.05,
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
    pulseOnHits: {
      type: 'boolean',
      label: { en: 'Pulse on hits', ru: 'Пульс на ударах' },
      default: true,
    },
    pulseStrength: {
      type: 'number',
      label: { en: 'Pulse strength', ru: 'Сила пульса' },
      default: 0.18,
      min: 0,
      max: 1,
      step: 0.02,
    },
  },
} satisfies EffectDefinition;
