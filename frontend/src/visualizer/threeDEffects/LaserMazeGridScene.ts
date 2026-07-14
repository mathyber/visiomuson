import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import { BaseThreeDScene, type ThreeDEffectDefinition, type ThreeDEffectParams } from './BaseThreeDScene.js';

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

/** Deterministic PRNG (mulberry32) — the maze path must come out identical every build so preview/export/recording match. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GridPoint { x: number; z: number }

/**
 * Random walk over the (cols+1)×(rows+1) intersection lattice between column footprints.
 * Avoids immediate backtracking, and — beyond that — avoids re-entering any node visited in the
 * last `RECENT_HISTORY` steps: without this, a plain "no U-turn" walk can still double back through
 * a short loop (e.g. right, down, left, up), which reads as a self-crossing figure-eight instead of
 * a laser path once it's drawn as a continuous tube. Falls back to a plain no-U-turn move, then to
 * any in-bounds move, when the stricter rule leaves no options (dead ends near the grid edge).
 */
const RECENT_HISTORY = 12;
function buildMazePath(cols: number, rows: number, steps: number, seed: number): GridPoint[] {
  const rand = mulberry32(seed);
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let a = Math.floor(cols / 2);
  let b = Math.floor(rows / 2);
  const nodes: Array<[number, number]> = [[a, b]];
  let lastDir: [number, number] | null = null;
  for (let i = 0; i < steps; i++) {
    const inBounds = ([dx, dy]: [number, number]) => {
      const na = a + dx, nb = b + dy;
      return na >= 0 && na <= cols && nb >= 0 && nb <= rows;
    };
    const notReverse = ([dx, dy]: [number, number]) => !lastDir || dx !== -lastDir[0] || dy !== -lastDir[1];
    const recent = new Set(nodes.slice(-RECENT_HISTORY).map(([na, nb]) => `${na},${nb}`));
    const notRecent = ([dx, dy]: [number, number]) => !recent.has(`${a + dx},${b + dy}`);

    let candidates = dirs.filter((d) => inBounds(d) && notReverse(d) && notRecent(d));
    if (candidates.length === 0) candidates = dirs.filter((d) => inBounds(d) && notReverse(d));
    if (candidates.length === 0) candidates = dirs.filter(inBounds);
    const [dx, dy] = candidates[Math.floor(rand() * candidates.length)] ?? [0, 0];
    a += dx; b += dy;
    lastDir = [dx, dy];
    nodes.push([a, b]);
  }

  // Close the walk into a loop by heading straight back to the start node (axis-aligned, one
  // bend). Without this the runner has to ping-pong back and forth over the same path each cycle,
  // which makes the beam visibly retrace — and thus shrink into — ground it just covered.
  // A closed loop lets it travel forward forever instead.
  const [startA, startB] = nodes[0]!;
  while (a !== startA || b !== startB) {
    const dx = a !== startA ? Math.sign(startA - a) : 0;
    const dy = dx === 0 ? Math.sign(startB - b) : 0;
    a += dx; b += dy;
    nodes.push([a, b]);
  }

  return nodes.map(([na, nb]) => ({ x: na, z: nb }));
}

/** Position at `phase` along the closed loop path (`path[0]` === `path[last]`) — always advances forward, never reverses. */
function loopPosition(path: GridPoint[], loopLen: number, rawPhase: number): GridPoint {
  const phase = ((rawPhase % loopLen) + loopLen) % loopLen;
  const i0 = Math.floor(phase);
  const i1 = i0 + 1;
  const frac = phase - i0;
  const p0 = path[i0]!, p1 = path[i1]!;
  return { x: p0.x + (p1.x - p0.x) * frac, z: p0.z + (p1.z - p0.z) * frac };
}

/** Excludes the palette's 2nd color, which is reserved for the laser only. */
function columnPalette(palette: string[]): string[] {
  if (palette.length <= 1) return palette.length > 0 ? palette : ['#4fc3f7'];
  const rest = [palette[0]!, ...palette.slice(2)];
  return rest.length > 0 ? rest : [palette[0]!];
}

const CELL_SIZE = 1.3;
// Dense, evenly-spaced samples over the phase span — connected by straight segments (not a smoothing
// spline) so the tube tracks the maze's actual right-angle corners instead of rounding through them.
const TRAIL_SAMPLES = 90;
const LASER_CORE_RADIUS = 0.032;
const LASER_GLOW_RADIUS = 0.11;
const FALLBACK_LASER_COLOR = '#ff3b3b';

interface LaserBeam {
  coreMesh: ThreeNS.Mesh;
  coreMaterial: ThreeNS.MeshBasicMaterial;
  coreGeometry: ThreeNS.BufferGeometry | null;
  glowMesh: ThreeNS.Mesh;
  glowMaterial: ThreeNS.MeshBasicMaterial;
  glowGeometry: ThreeNS.BufferGeometry | null;
  phaseOffset: number;
}

export class LaserMazeGridScene extends BaseThreeDScene {
  readonly name = 'Laser Maze Grid';

  private group!: ThreeNS.Group;
  private boxGeometry!: ThreeNS.BoxGeometry;
  private columnMeshes: ThreeNS.Mesh[] = [];
  private columnMaterials: ThreeNS.MeshStandardMaterial[] = [];
  private columnBandIdx: number[] = [];
  private columnBaseHeight: number[] = [];
  private mazePath: GridPoint[] = [];
  private mazeLoopLen = 0;
  private beams: LaserBeam[] = [];
  private cols = 0;
  private rows = 0;
  private gap = 0;
  private beamCount = 1;
  private coreRadius = LASER_CORE_RADIUS;
  private glowRadius = LASER_GLOW_RADIUS;
  private THREE!: typeof ThreeNS;

  /**
   * Re-fits the camera every frame instead of once at build() — the runtime only updates
   * `camera.aspect` on canvas resize (project aspect-ratio changes), it doesn't rebuild the scene,
   * so framing computed once at build() would otherwise go stale until some *other* param change
   * happened to trigger needsRebuild().
   */
  private applyCameraFraming(camera: ThreeNS.PerspectiveCamera): void {
    const gridW = this.cols * CELL_SIZE;
    const gridD = this.rows * CELL_SIZE;
    // Fixed, generous headroom (not tied to the live laserHeight/pulseAmount params) so changing
    // them at render time never needs a camera-refitting rebuild either.
    const heightExtent = 9;

    const fovDeg = 50;
    const elevationDeg = 34;
    const aspect = camera.aspect || 16 / 9;
    const vFovRad = (fovDeg * Math.PI) / 180;
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    const distForWidth = (gridW / 2) / Math.tan(hFovRad / 2);
    const distForDepth = (gridD / 2 * 0.65) / Math.tan(vFovRad / 2);
    const distForHeight = (heightExtent * 0.9) / Math.tan(vFovRad / 2);
    const dist = Math.max(distForWidth, distForDepth, distForHeight, 5) * 1.04;

    camera.fov = fovDeg;
    camera.position.set(0, dist * Math.sin((elevationDeg * Math.PI) / 180), dist * Math.cos((elevationDeg * Math.PI) / 180));
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
  }

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    this.THREE = THREE;
    this.cols = clampInt(params.columns, 3, 16, 8);
    this.rows = clampInt(params.rows, 3, 16, 6);
    this.gap = clampNum(params.gap, 0.3, 0.85, 0.65);
    this.beamCount = clampInt(params.beamCount, 1, 6, 1);

    this.applyCameraFraming(camera);

    this.group = new THREE.Group();

    // The beam must fit inside the actual corridor width (which shrinks as `gap` shrinks), or its
    // glow geometrically overlaps the neighboring columns' faces and reads as "shining through" them.
    const corridorWidth = CELL_SIZE * this.gap;
    const maxGlowRadius = corridorWidth * 0.42;
    const shrink = Math.min(1, maxGlowRadius / LASER_GLOW_RADIUS);
    this.coreRadius = LASER_CORE_RADIUS * shrink;
    this.glowRadius = LASER_GLOW_RADIUS * shrink;

    // No ground plane — only the columns and the laser mark the space (per request: "убираем пол").
    const columnSize = CELL_SIZE * (1 - this.gap);
    this.boxGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.columnMeshes = [];
    this.columnMaterials = [];
    this.columnBandIdx = [];
    this.columnBaseHeight = [];
    const rand = mulberry32(this.cols * 7919 + this.rows * 104729 + 17);
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows; r++) {
        const material = new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.45 });
        const mesh = new THREE.Mesh(this.boxGeometry, material);
        const x = (c - (this.cols - 1) / 2) * CELL_SIZE;
        const z = (r - (this.rows - 1) / 2) * CELL_SIZE;
        mesh.position.set(x, 0, z);
        mesh.scale.set(columnSize, 0.001, columnSize);
        this.group.add(mesh);
        this.columnMeshes.push(mesh);
        this.columnMaterials.push(material);
        this.columnBandIdx.push(Math.floor(rand() * 30));
        this.columnBaseHeight.push(0.15 + rand() * 0.25);
      }
    }

    // Laser(s) run through the corridors between columns — the intersection lattice, one size class up from the column grid.
    this.mazePath = buildMazePath(this.cols, this.rows, 90, this.cols * 733 + this.rows * 911 + 5);
    this.mazeLoopLen = this.mazePath.length - 1;

    // Two-layer beam per runner: a bright core plus a soft additive halo (clamped to fit the corridor).
    // Multiple beams share the same maze path, spread out by phase offset so they don't bunch together.
    this.beams = [];
    for (let i = 0; i < this.beamCount; i++) {
      const coreMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: true });
      const coreMesh = new THREE.Mesh(new THREE.BufferGeometry(), coreMaterial);
      this.group.add(coreMesh);

      const glowMaterial = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      const glowMesh = new THREE.Mesh(new THREE.BufferGeometry(), glowMaterial);
      this.group.add(glowMesh);

      this.beams.push({
        coreMesh, coreMaterial, coreGeometry: null,
        glowMesh, glowMaterial, glowGeometry: null,
        phaseOffset: (i / this.beamCount) * this.mazeLoopLen,
      });
    }

    scene.add(this.group);
  }

  update(camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[], params: ThreeDEffectParams): void {
    const THREE = this.THREE;
    const spin = clampNum(params.spin, -1, 1, 0.15);
    const pulseAmount = clampNum(params.pulseAmount, 0, 2.5, 1.2);
    const mazeSpeed = clampNum(params.mazeSpeed, 0.2, 4, 1.4);
    const rotateEnabled = typeof params.rotateEnabled === 'boolean' ? params.rotateEnabled : true;
    const baseAngleYRad = (clampNum(params.baseAngleY, 0, 360, 0) * Math.PI) / 180;
    const baseAngleXRad = (clampNum(params.baseAngleX, 0, 360, 0) * Math.PI) / 180;
    const bands = audioData?.octaveBands;
    const bass = audioData?.bass ?? 0;

    // Re-fit every frame — cheap, and the only way to react to a live canvas aspect-ratio change
    // without needing an unrelated structural param to also change first (see conversation notes).
    this.applyCameraFraming(camera);

    // Tumbles on two axes, same as Orbit Grid — a lone Y-spin reads as flat/2D, the X wobble is what
    // sells it as 3D. Each axis has its own starting offset while spinning, which becomes its frozen
    // angle when rotation is switched off.
    if (rotateEnabled) {
      this.group.rotation.y = baseAngleYRad + timeSec * spin;
      this.group.rotation.x = baseAngleXRad + timeSec * spin * (0.35 / 0.6);
    } else {
      this.group.rotation.y = baseAngleYRad;
      this.group.rotation.x = baseAngleXRad;
    }

    // Columns stay put and only resize — no respawning, per request. Growth is symmetric around each
    // column's own center (position.y stays 0; BoxGeometry(1,1,1) is centered at its origin, so scale
    // alone makes it expand/shrink both up and down at once, not just grow up from a fixed base).
    const colPalette = columnPalette(palette);
    for (let i = 0; i < this.columnMeshes.length; i++) {
      const bandEnergy = bands ? (bands[this.columnBandIdx[i]!] ?? 0) : bass;
      const height = Math.max(0.02, this.columnBaseHeight[i]! + bandEnergy * pulseAmount * 3.2);
      const mesh = this.columnMeshes[i]!;
      mesh.scale.y = height;
      this.columnMaterials[i]!.color.set(colPalette[i % colPalette.length]!);
    }

    // The palette's 2nd color belongs exclusively to the laser — columns above never use it.
    const laserColor = palette.length >= 2 ? palette[1]! : (palette[0] ?? FALLBACK_LASER_COLOR);

    const worldOf = (p: GridPoint) => ({
      x: (p.x - this.cols / 2) * CELL_SIZE,
      z: (p.z - this.rows / 2) * CELL_SIZE,
    });

    const bassBoost = 1 + bass * 0.35;
    const glowOpacityBase = 0.3 + bass * 0.35;
    const laserLength = clampNum(params.laserLength, 1, 20, 9.6);
    const laserHeight = clampNum(params.laserHeight, 0, 8, 2.4);
    const trailStep = laserLength / (TRAIL_SAMPLES - 1);

    for (const beam of this.beams) {
      beam.coreMaterial.color.set(laserColor);
      beam.glowMaterial.color.set(laserColor);
      // Subtle electric shimmer, phase-shifted per beam so multiple runners don't flicker in lockstep.
      const flicker = 0.9 + 0.1 * Math.sin(timeSec * 50 + beam.phaseOffset);
      beam.glowMaterial.opacity = Math.min(0.8, glowOpacityBase * flicker);

      const phase = timeSec * mazeSpeed + beam.phaseOffset;
      const trail: ThreeNS.Vector3[] = [];
      for (let k = 0; k < TRAIL_SAMPLES; k++) {
        const g = loopPosition(this.mazePath, this.mazeLoopLen, phase - k * trailStep);
        const w = worldOf(g);
        trail.push(new THREE.Vector3(w.x, laserHeight, w.z));
      }

      beam.coreGeometry?.dispose();
      beam.glowGeometry?.dispose();
      if (trail.length >= 2) {
        // Straight segments between dense samples — bends stay sharp (90°) instead of a smoothed/rounded spline.
        const curvePath = new THREE.CurvePath<ThreeNS.Vector3>();
        for (let i = 0; i < trail.length - 1; i++) {
          curvePath.add(new THREE.LineCurve3(trail[i]!, trail[i + 1]!));
        }
        const tubularSegments = (trail.length - 1) * 2;
        beam.coreGeometry = new THREE.TubeGeometry(curvePath, tubularSegments, this.coreRadius * bassBoost, 6, false);
        beam.glowGeometry = new THREE.TubeGeometry(curvePath, tubularSegments, this.glowRadius * bassBoost, 6, false);
      } else {
        beam.coreGeometry = new THREE.BufferGeometry();
        beam.glowGeometry = new THREE.BufferGeometry();
      }
      beam.coreMesh.geometry = beam.coreGeometry;
      beam.glowMesh.geometry = beam.glowGeometry;
    }
  }

  dispose(): void {
    this.boxGeometry.dispose();
    for (const material of this.columnMaterials) material.dispose();
    for (const beam of this.beams) {
      beam.coreMaterial.dispose();
      beam.glowMaterial.dispose();
      beam.coreGeometry?.dispose();
      beam.glowGeometry?.dispose();
    }
  }

  needsRebuild(params: ThreeDEffectParams): boolean {
    return this.cols !== clampInt(params.columns, 3, 16, 8)
      || this.rows !== clampInt(params.rows, 3, 16, 6)
      || this.gap !== clampNum(params.gap, 0.3, 0.85, 0.65)
      || this.beamCount !== clampInt(params.beamCount, 1, 6, 1);
  }
}

export const laserMazeGridDefinition: ThreeDEffectDefinition = {
  ctor: LaserMazeGridScene,
  icon: '▦',
  label: { en: 'Laser Maze Grid (3D)', ru: 'Лазерный лабиринт (3D)' },
  audioBias: { bassBoost: 1.1, trebleBoost: 1.2, speed: 1 },
  params: {
    columns: {
      type: 'number',
      label: { en: 'Columns', ru: 'Столбцы' },
      default: 8,
      min: 3,
      max: 16,
      step: 1,
      ui: 'slider',
    },
    rows: {
      type: 'number',
      label: { en: 'Rows', ru: 'Ряды' },
      default: 6,
      min: 3,
      max: 16,
      step: 1,
      ui: 'slider',
    },
    gap: {
      type: 'number',
      label: { en: 'Gap between blocks', ru: 'Промежуток между блоками' },
      default: 0.65,
      min: 0.3,
      max: 0.85,
      step: 0.01,
      ui: 'slider',
    },
    pulseAmount: {
      type: 'number',
      label: { en: 'Audio pulse', ru: 'Реакция на аудио' },
      default: 1.2,
      min: 0,
      max: 2.5,
      step: 0.05,
      ui: 'slider',
    },
    rotateEnabled: {
      type: 'boolean',
      label: { en: 'Rotation enabled', ru: 'Вращение включено' },
      default: true,
    },
    spin: {
      type: 'number',
      label: { en: 'Spin speed', ru: 'Скорость вращения' },
      default: 0.15,
      min: -1,
      max: 1,
      step: 0.01,
      ui: 'slider',
    },
    baseAngleY: {
      type: 'number',
      label: { en: 'Base angle Y (°)', ru: 'Начальный угол Y (°)' },
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      ui: 'slider',
    },
    baseAngleX: {
      type: 'number',
      label: { en: 'Base angle X (°)', ru: 'Начальный угол X (°)' },
      default: 0,
      min: 0,
      max: 360,
      step: 1,
      ui: 'slider',
    },
    mazeSpeed: {
      type: 'number',
      label: { en: 'Laser speed', ru: 'Скорость луча' },
      default: 1.4,
      min: 0.2,
      max: 4,
      step: 0.1,
      ui: 'slider',
    },
    beamCount: {
      type: 'number',
      label: { en: 'Beam count', ru: 'Кол-во лучей' },
      default: 1,
      min: 1,
      max: 6,
      step: 1,
      ui: 'slider',
    },
    laserLength: {
      type: 'number',
      label: { en: 'Laser length', ru: 'Длина луча' },
      default: 9.6,
      min: 1,
      max: 20,
      step: 0.2,
      ui: 'slider',
    },
    laserHeight: {
      type: 'number',
      label: { en: 'Laser height (from floor)', ru: 'Высота луча (от пола)' },
      default: 2.4,
      min: 0,
      max: 8,
      step: 0.1,
      ui: 'slider',
    },
  },
};
