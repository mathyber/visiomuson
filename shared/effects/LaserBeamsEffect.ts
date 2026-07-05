import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

type Beam = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  lineWidth: number;
  colorIndex: number;
  alphaMul: number;
  age: number;
  life: number;
};

const DEFAULT_SEED = 7711;

function toUint32(value: number): number {
  return Math.floor(value) >>> 0;
}

function clampDt(dt: number): number {
  return Math.max(1 / 240, Math.min(0.2, Number.isFinite(dt) ? dt : 1 / 30));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function orientationWeight(dx: number, dy: number, width: number, height: number): number {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const total = absDx + absDy;
  if (total < 1e-6) return 0;
  const horizontal = absDx / total;
  const aspect = width > 1e-6 ? height / width : 1;

  // In portrait formats we slightly favor near-horizontal beams to avoid
  // visually over-dense near-vertical bundles.
  if (aspect <= 1.06) return 1;
  const portraitStrength = clamp01((aspect - 1.06) / 0.88);
  const minWeight = 0.38 + 0.22 * (1 - portraitStrength);
  return clamp(minWeight + horizontal * (1 - minWeight), 0, 1);
}

/** Edge: 0 top, 1 right, 2 bottom, 3 left */
function edgePoint(edge: number, u: number, w: number, h: number): { x: number; y: number } {
  const t = clamp01(u);
  switch (edge & 3) {
    case 0:
      return { x: t * w, y: 0 };
    case 1:
      return { x: w, y: t * h };
    case 2:
      return { x: t * w, y: h };
    default:
      return { x: 0, y: t * h };
  }
}

type Rgb = { r: number; g: number; b: number };

function parseColor(color: string): Rgb | null {
  const trimmed = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hex) {
    const raw =
      hex[1].length === 3 ? hex[1].split('').map((ch) => ch + ch).join('') : hex[1];
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
    };
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgb) {
    return {
      r: clamp(Math.round(Number(rgb[1])), 0, 255),
      g: clamp(Math.round(Number(rgb[2])), 0, 255),
      b: clamp(Math.round(Number(rgb[3])), 0, 255),
    };
  }
  return null;
}

function brightenScreen(color: string, amount: number): string {
  const p = parseColor(color);
  if (!p) return color;
  const k = clamp01(amount);
  const lift = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${lift(p.r)}, ${lift(p.g)}, ${lift(p.b)})`;
}

function withAlpha(color: string, alpha: number): string {
  const p = parseColor(color);
  if (!p) return `rgba(255,255,255,${clamp(alpha, 0, 1)})`;
  return `rgba(${p.r},${p.g},${p.b},${clamp(alpha, 0, 1)})`;
}

export class LaserBeamsEffect extends BaseEffect {
  readonly name = 'Laser Beams';

  private beams: Beam[] = [];
  private seed = toUint32(DEFAULT_SEED);
  private rng = this.seed;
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
    this.beams = [];
    this.spawnCredit = 0;
  }

  private readParams(params: EffectParams = {}): {
    maxBeams: number;
    minThickness: number;
    maxThickness: number;
    minLifeSec: number;
    maxLifeSec: number;
    spawnRate: number;
    glow: number;
    opacitySpread: number;
    blendLighter: boolean;
  } {
    const maxBeams = typeof params.maxBeams === 'number'
      ? Math.max(1, Math.min(80, Math.round(params.maxBeams)))
      : 28;

    let minThickness = typeof params.minThickness === 'number'
      ? clamp(params.minThickness, 0.2, 4)
      : 0.45;
    let maxThickness = typeof params.maxThickness === 'number'
      ? clamp(params.maxThickness, 0.2, 5)
      : 2.1;
    if (maxThickness < minThickness) [minThickness, maxThickness] = [maxThickness, minThickness];

    let minLifeSec = typeof params.minLifeSec === 'number'
      ? clamp(params.minLifeSec, 0.06, 4)
      : 0.14;
    let maxLifeSec = typeof params.maxLifeSec === 'number'
      ? clamp(params.maxLifeSec, 0.06, 6)
      : 0.95;
    if (maxLifeSec < minLifeSec) {
      const t = minLifeSec;
      minLifeSec = maxLifeSec;
      maxLifeSec = t;
    }

    const spawnRate = typeof params.spawnRate === 'number'
      ? clamp(params.spawnRate, 0, 100)
      : 12;

    const glow = typeof params.glow === 'number' ? clamp(params.glow, 0, 2.5) : 0;
    const opacitySpread = typeof params.opacitySpread === 'number'
      ? clamp(params.opacitySpread, 0, 1)
      : 0;
    const blendLighter = params.blendLighter === true;

    return {
      maxBeams,
      minThickness,
      maxThickness,
      minLifeSec,
      maxLifeSec,
      spawnRate,
      glow,
      opacitySpread,
      blendLighter,
    };
  }

  private spawnBeam(width: number, height: number, paletteLen: number, params: EffectParams): void {
    if (width < 4 || height < 4 || paletteLen < 1) return;

    const w = width;
    const h = height;
    const minDim = Math.min(w, h);
    const diag = Math.hypot(w, h);

    let e0 = Math.floor(this.rand() * 4);
    let e1 = Math.floor(this.rand() * 4);
    let guard = 0;
    while (e1 === e0 && guard++ < 8) {
      e1 = Math.floor(this.rand() * 4);
    }
    if (e1 === e0) e1 = (e0 + 2) & 3;

    let p0 = edgePoint(e0, this.rand(), w, h);
    let p1 = edgePoint(e1, this.rand(), w, h);
    let dx = p1.x - p0.x;
    let dy = p1.y - p0.y;
    let len = Math.hypot(dx, dy);

    let attempts = 0;
    while (attempts++ < 8) {
      if (len >= diag * 0.18) {
        const weight = orientationWeight(dx, dy, w, h);
        if (this.rand() <= weight) break;
      }
      p0 = edgePoint(e0, this.rand(), w, h);
      p1 = edgePoint(e1, this.rand(), w, h);
      dx = p1.x - p0.x;
      dy = p1.y - p0.y;
      len = Math.hypot(dx, dy);
    }
    if (len < diag * 0.18) return;

    const { minThickness, maxThickness, glow } = this.readParams(params);
    const tScale = minThickness + this.rand() * (maxThickness - minThickness);
    const lineWidth = minDim * (0.0014 + tScale * 0.0055);
    const ux = len > 1e-6 ? dx / len : 1;
    const uy = len > 1e-6 ? dy / len : 0;
    // Intentionally large extension so beam ends stay far outside the frame.
    const overscan = Math.max(
      lineWidth * 12,
      minDim * (0.14 + glow * 0.1),
    );
    const x0 = p0.x - ux * overscan;
    const y0 = p0.y - uy * overscan;
    const x1 = p1.x + ux * overscan;
    const y1 = p1.y + uy * overscan;

    const life = (() => {
      const { minLifeSec, maxLifeSec } = this.readParams(params);
      return minLifeSec + this.rand() * (maxLifeSec - minLifeSec);
    })();

    const colorIndex = Math.floor(this.rand() * paletteLen);
    const { opacitySpread } = this.readParams(params);
    const alphaMul = 1 - this.rand() * opacitySpread;

    this.beams.push({
      x0,
      y0,
      x1,
      y1,
      lineWidth,
      colorIndex,
      alphaMul,
      age: 0,
      life,
    });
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
    const { maxBeams, spawnRate } = this.readParams(params);
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);

    for (const b of this.beams) {
      b.age += dt;
    }
    this.beams = this.beams.filter((b) => b.age < b.life);

    const beatBoost = crossingActive ? 2.4 : 0;
    const hitBoost = crossingLevel * 2;
    const audioBoost = 0.5 + data.energySmoothed * 1.35 + beatBoost + hitBoost;

    this.spawnCredit += dt * spawnRate * audioBoost;
    if (this.spawnCredit > 8) this.spawnCredit = 8;

    if (this.beams.length === 0 && this.spawnCredit < 1) {
      this.spawnCredit = 1;
    }

    while (this.spawnCredit >= 1 && this.beams.length < maxBeams) {
      this.spawnBeam(width, height, paletteLen, params);
      this.spawnCredit -= 1;
    }
  }

  private opacity(b: Beam): number {
    const t = b.life > 1e-6 ? b.age / b.life : 1;
    if (t < 0.12) return t / 0.12;
    if (t > 0.82) return Math.max(0, (1 - t) / 0.18);
    return 1;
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
      beams: this.beams.map((b) => ({ ...b })),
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
    const incoming = state.beams as Beam[] | undefined;
    if (Array.isArray(incoming)) {
      this.beams = incoming
        .filter(
          (b) =>
            typeof b?.x0 === 'number'
            && typeof b?.y0 === 'number'
            && typeof b?.x1 === 'number'
            && typeof b?.y1 === 'number'
            && typeof b?.lineWidth === 'number'
            && typeof b?.colorIndex === 'number'
            && typeof b?.age === 'number'
            && typeof b?.life === 'number',
        )
        .map((b) => ({
          x0: b.x0,
          y0: b.y0,
          x1: b.x1,
          y1: b.y1,
          lineWidth: b.lineWidth,
          colorIndex: b.colorIndex,
          alphaMul: typeof b.alphaMul === 'number' ? clamp(b.alphaMul, 0, 1) : 1,
          age: b.age,
          life: b.life,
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

    const colors = palette.length > 0 ? palette : ['#fff44f', '#ff3355', '#33f0ff', '#44ff66'];
    const { glow, blendLighter } = this.readParams(params);
    const minDim = Math.min(width, height);

    ctx.save();
    if (blendLighter) {
      ctx.globalCompositeOperation = 'lighter';
    }
    ctx.lineCap = 'round';

    for (const b of this.beams) {
      const a = this.opacity(b) * clamp(b.alphaMul, 0, 1);
      if (a <= 0.001) continue;

      const color = colors[((b.colorIndex % colors.length) + colors.length) % colors.length] ?? '#ffffff';

      ctx.save();
      ctx.globalAlpha *= a;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);

      if (glow > 0.02) {
        const g = Math.min(glow, 2.5);
        const gn = g / 2.5;
        // Low glow stays subtle; high glow ramps blur/alpha superlinearly so the top of the slider reads clearly.
        const blur = minDim * (0.0028 + 0.014 * g + 0.042 * g * g) * (0.55 + a * 0.45);
        const shadowAlpha = Math.min(0.94, 0.36 + 0.38 * gn + 0.28 * gn * gn);
        const brightenAmt = 0.26 + 0.52 * gn;
        ctx.strokeStyle = color;
        ctx.lineWidth = b.lineWidth * (1 + gn * gn * 0.55);
        ctx.shadowColor = withAlpha(brightenScreen(color, brightenAmt), shadowAlpha);
        ctx.shadowBlur = blur;
        ctx.stroke();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = b.lineWidth;
        ctx.shadowBlur = 0;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }
}

export const laserBeamsEffectDefinition = {
  ctor: LaserBeamsEffect,
  icon: '/',
  label: {
    en: 'Laser Beams',
    ru: 'Лазерные лучи',
  },
  category: 'geometry',
  fullscreen: true,
  audioBias: {
    bassBoost: 1.1,
    trebleBoost: 1.05,
    speed: 1.15,
  },
  stateful: true,
  params: {
    maxBeams: {
      type: 'number',
      label: { en: 'Max beams', ru: 'Макс. лучей' },
      default: 28,
      min: 4,
      max: 80,
      step: 1,
    },
    minThickness: {
      type: 'number',
      label: { en: 'Min thickness', ru: 'Мин. толщина' },
      default: 0.45,
      min: 0.2,
      max: 4,
      step: 0.05,
    },
    maxThickness: {
      type: 'number',
      label: { en: 'Max thickness', ru: 'Макс. толщина' },
      default: 2.1,
      min: 0.2,
      max: 5,
      step: 0.05,
    },
    minLifeSec: {
      type: 'number',
      label: { en: 'Min lifetime (s)', ru: 'Мин. время (с)' },
      default: 0.14,
      min: 0.06,
      max: 3,
      step: 0.02,
    },
    maxLifeSec: {
      type: 'number',
      label: { en: 'Max lifetime (s)', ru: 'Макс. время (с)' },
      default: 0.95,
      min: 0.08,
      max: 5,
      step: 0.05,
    },
    spawnRate: {
      type: 'number',
      label: { en: 'Spawn rate', ru: 'Частота' },
      default: 12,
      min: 0,
      max: 100,
      step: 1,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
    opacitySpread: {
      type: 'number',
      label: { en: 'Opacity spread', ru: 'Разброс прозрачности' },
      default: 0,
      min: 0,
      max: 1,
      step: 0.05,
    },
    blendLighter: {
      type: 'boolean',
      label: { en: 'Additive blend', ru: 'Аддитивное смешение' },
      default: false,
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
