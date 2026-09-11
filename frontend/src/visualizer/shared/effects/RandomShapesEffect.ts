import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

/** Resolved drawable shape (never `mixed`). */
type ShapeKind = 'square' | 'circle' | 'triangle' | 'diamond' | 'rounded';

type ShapeBlob = {
  x: number;
  y: number;
  s: number;
  colorIndex: number;
  age: number;
  life: number;
  kind: ShapeKind;
};

const SHAPE_KINDS: ShapeKind[] = ['square', 'circle', 'triangle', 'diamond', 'rounded'];

const DEFAULT_SEED = 4242;

function toUint32(value: number): number {
  return Math.floor(value) >>> 0;
}

function clampDt(dt: number): number {
  return Math.max(1 / 240, Math.min(0.2, Number.isFinite(dt) ? dt : 1 / 30));
}

/**
 * Scale user-facing size sliders by the shorter frame dimension so shapes
 * keep the same apparent size regardless of aspect ratio (16:9, 9:16, 1:1, ...).
 *
 * Baseline: 1080p height (16:9 reference) => factor 1.
 */
function shapeSizeScale(width: number, height: number): number {
  const dim = Math.min(
    Number.isFinite(width) ? width : 1920,
    Number.isFinite(height) ? height : 1080,
  );
  return Math.max(1e-3, dim) / 1080;
}

function toShapeMode(value: unknown): ShapeKind | 'mixed' {
  if (value === 'mixed') return 'mixed';
  if (value === 'square' || value === 'circle' || value === 'triangle' || value === 'diamond' || value === 'rounded') {
    return value;
  }
  return 'square';
}

function isShapeKind(s: unknown): s is ShapeKind {
  return s === 'square' || s === 'circle' || s === 'triangle' || s === 'diamond' || s === 'rounded';
}

export class RandomShapesEffect extends BaseEffect {
  readonly name = 'Random Shapes';

  private shapes: ShapeBlob[] = [];
  private seed = toUint32(DEFAULT_SEED);
  private rng = this.seed;
  /** Fractional spawns kept in state so preroll and drawing stay in sync. */
  private spawnCredit = 0;

  private rand(): number {
    this.rng = (1664525 * this.rng + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }

  private resolveSeed(params: EffectParams = {}): number {
    const raw = params.seed;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return toUint32(DEFAULT_SEED);
    }
    return toUint32(raw);
  }

  private ensureSeed(params?: EffectParams): void {
    const next = this.resolveSeed(params);
    if (next === this.seed) return;
    this.seed = next;
    this.rng = next;
    this.shapes = [];
    this.spawnCredit = 0;
  }

  private readParams(params: EffectParams = {}): {
    maxShapes: number;
    minSize: number;
    maxSize: number;
    minLifeSec: number;
    maxLifeSec: number;
    spawnRate: number;
  } {
    const maxShapes = typeof params.maxShapes === 'number'
      ? Math.max(1, Math.min(300, Math.round(params.maxShapes)))
      : 48;
    let minSize = typeof params.minSize === 'number' ? Math.max(2, Math.min(300, params.minSize)) : 6;
    let maxSize = typeof params.maxSize === 'number' ? Math.max(2, Math.min(1200, params.maxSize)) : 72;
    if (maxSize < minSize) [minSize, maxSize] = [maxSize, minSize];

    let minLifeSec = typeof params.minLifeSec === 'number'
      ? Math.max(0.08, Math.min(4, params.minLifeSec))
      : 0.22;
    let maxLifeSec = typeof params.maxLifeSec === 'number'
      ? Math.max(0.08, Math.min(6, params.maxLifeSec))
      : 1.35;
    if (maxLifeSec < minLifeSec) {
      const t = minLifeSec;
      minLifeSec = maxLifeSec;
      maxLifeSec = t;
    }

    const spawnRate = typeof params.spawnRate === 'number'
      ? Math.max(0, Math.min(120, params.spawnRate))
      : 14;

    return { maxShapes, minSize, maxSize, minLifeSec, maxLifeSec, spawnRate };
  }

  private pickKindForSpawn(params: EffectParams): ShapeKind {
    const mode = toShapeMode(params.shape);
    if (mode !== 'mixed') return mode;
    const idx = Math.floor(this.rand() * SHAPE_KINDS.length);
    return SHAPE_KINDS[Math.min(SHAPE_KINDS.length - 1, idx)] ?? 'square';
  }

  private spawnShape(width: number, height: number, paletteLen: number, params: EffectParams): void {
    if (width < 2 || height < 2 || paletteLen < 1) return;

    const { minSize, maxSize, minLifeSec, maxLifeSec } = this.readParams(params);
    const scale = shapeSizeScale(width, height);
    const minPx = Math.max(2, minSize * scale);
    const maxPx = Math.max(minPx, maxSize * scale);
    const s = minPx + this.rand() * (maxPx - minPx);
    const maxX = Math.max(0, width - s);
    const maxY = Math.max(0, height - s);
    const x = maxX > 0 ? this.rand() * maxX : 0;
    const y = maxY > 0 ? this.rand() * maxY : 0;
    const life = minLifeSec + this.rand() * (maxLifeSec - minLifeSec);
    const colorIndex = Math.floor(this.rand() * paletteLen);
    const kind = this.pickKindForSpawn(params);

    this.shapes.push({ x, y, s, colorIndex, age: 0, life, kind });
  }

  private advance(
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clampDt(data.deltaTime);
    const paletteLen = Math.max(1, palette.length);
    const { maxShapes, spawnRate } = this.readParams(params);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);

    for (const sh of this.shapes) {
      sh.age += dt;
    }
    this.shapes = this.shapes.filter((sh) => sh.age < sh.life);

    const beatBoost = crossingActive ? 2.8 : 0;
    const hitBoost = crossingLevel * 2.2;
    const audioBoost = 0.45 + data.energySmoothed * 1.55 + beatBoost + hitBoost;

    this.spawnCredit += dt * spawnRate * audioBoost;
    if (this.spawnCredit > 6) this.spawnCredit = 6;

    // Single-frame callers (e.g. effect picker thumbnail) use real dt (~1/60s), so credit
    // often stays < 1 and the canvas stays empty until RAF hover — boost cold start only.
    if (this.shapes.length === 0 && this.spawnCredit < 1) {
      this.spawnCredit = 1;
    }

    while (this.spawnCredit >= 1 && this.shapes.length < maxShapes) {
      this.spawnShape(width, height, paletteLen, params);
      this.spawnCredit -= 1;
    }
  }

  private opacity(sh: ShapeBlob): number {
    const t = sh.life > 1e-6 ? sh.age / sh.life : 1;
    if (t < 0.1) return t / 0.1;
    if (t > 0.85) return Math.max(0, (1 - t) / 0.15);
    return 1;
  }

  private drawBlob(ctx: Ctx2D, sh: ShapeBlob): void {
    const { x, y, s, kind } = sh;
    const cx = x + s * 0.5;
    const cy = y + s * 0.5;

    if (kind === 'square') {
      ctx.fillRect(x, y, s, s);
      return;
    }
    if (kind === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (kind === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(x + s, y + s);
      ctx.lineTo(x, y + s);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (kind === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(x + s, cy);
      ctx.lineTo(cx, y + s);
      ctx.lineTo(x, cy);
      ctx.closePath();
      ctx.fill();
      return;
    }
    // rounded
    const r = Math.max(1, Math.min(s * 0.22, 16));
    ctx.beginPath();
    ctx.roundRect(x, y, s, s, r);
    ctx.fill();
  }

  tick(
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.ensureSeed(params);
    this.advance(data, width, height, palette, params);
  }

  getState(): EffectState {
    return {
      shapes: this.shapes.map((s) => ({ ...s })),
      seed: this.seed,
      rng: this.rng,
      spawnCredit: this.spawnCredit,
    };
  }

  setState(state: EffectState): void {
    if (typeof state.seed === 'number' && Number.isFinite(state.seed)) {
      this.seed = toUint32(state.seed);
    }
    if (typeof state.rng === 'number' && Number.isFinite(state.rng)) {
      this.rng = toUint32(state.rng);
    }
    if (typeof state.spawnCredit === 'number' && Number.isFinite(state.spawnCredit)) {
      this.spawnCredit = state.spawnCredit;
    }
    const incoming = state.shapes as ShapeBlob[] | undefined;
    if (Array.isArray(incoming)) {
      this.shapes = incoming
        .filter(
          (s) =>
            typeof s?.x === 'number'
            && typeof s?.y === 'number'
            && typeof s?.s === 'number'
            && typeof s?.colorIndex === 'number'
            && typeof s?.age === 'number'
            && typeof s?.life === 'number',
        )
        .map((s) => ({
          x: s.x,
          y: s.y,
          s: s.s,
          colorIndex: s.colorIndex,
          age: s.age,
          life: s.life,
          kind: isShapeKind(s.kind) ? s.kind : 'square',
        }));
    }
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.ensureSeed(params);
    this.advance(data, width, height, palette, params);

    const colors = palette.length > 0 ? palette : ['#ffffff'];

    for (const sh of this.shapes) {
      const a = this.opacity(sh);
      if (a <= 0.001) continue;

      const fill = colors[((sh.colorIndex % colors.length) + colors.length) % colors.length] ?? '#ffffff';

      ctx.save();
      // Multiply fade into the layer opacity already set by the renderer (assigning `= a` overwrote it).
      ctx.globalAlpha *= a;
      ctx.fillStyle = fill;
      this.drawBlob(ctx, sh);
      ctx.restore();
    }
  }
}

export const randomShapesEffectDefinition = {
  ctor: RandomShapesEffect,
  icon: '◇',
  label: {
    en: 'Random Shapes',
    ru: 'Случайные фигуры',
  },
  category: 'particles',
  fullscreen: true,
  audioBias: {
    bassBoost: 1.05,
    trebleBoost: 1.0,
    speed: 1.25,
  },
  stateful: true,
  params: {
    shape: {
      type: 'select',
      label: { en: 'Shape', ru: 'Фигура' },
      default: 'square',
      options: [
        { value: 'square', label: { en: 'Square', ru: 'Квадрат' } },
        { value: 'circle', label: { en: 'Circle', ru: 'Круг' } },
        { value: 'triangle', label: { en: 'Triangle', ru: 'Треугольник' } },
        { value: 'diamond', label: { en: 'Diamond', ru: 'Ромб' } },
        { value: 'rounded', label: { en: 'Rounded square', ru: 'Скруглённый квадрат' } },
        { value: 'mixed', label: { en: 'Mixed (random)', ru: 'Смесь (случайно)' } },
      ],
    },
    maxShapes: {
      type: 'number',
      label: { en: 'Max shapes', ru: 'Макс. фигур' },
      default: 48,
      min: 4,
      max: 200,
      step: 1,
    },
    minSize: {
      type: 'number',
      label: { en: 'Min size (px @1080h)', ru: 'Мин. размер (px @1080h)' },
      default: 6,
      min: 2,
      max: 300,
      step: 1,
    },
    maxSize: {
      type: 'number',
      label: { en: 'Max size (px @1080h)', ru: 'Макс. размер (px @1080h)' },
      default: 72,
      min: 2,
      max: 900,
      step: 1,
    },
    minLifeSec: {
      type: 'number',
      label: { en: 'Min lifetime (s)', ru: 'Мин. время жизни (с)' },
      default: 0.22,
      min: 0.08,
      max: 3,
      step: 0.02,
    },
    maxLifeSec: {
      type: 'number',
      label: { en: 'Max lifetime (s)', ru: 'Макс. время жизни (с)' },
      default: 1.35,
      min: 0.1,
      max: 5,
      step: 0.05,
    },
    spawnRate: {
      type: 'number',
      label: { en: 'Spawn rate', ru: 'Частота появления' },
      default: 14,
      min: 0,
      max: 80,
      step: 1,
    },
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: 'Сид' },
      default: DEFAULT_SEED,
      min: 0,
      max: 999_999,
      step: 1,
      ui: 'input',
    },
  },
} satisfies EffectDefinition;
