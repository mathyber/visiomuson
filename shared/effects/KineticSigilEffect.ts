import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function readNumber(params: EffectParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readBoolean(params: EffectParams, key: string, fallback: boolean): boolean {
  const value = params[key];
  return typeof value === 'boolean' ? value : fallback;
}

function hexToRgb(color: string): { r: number; g: number; b: number } | null {
  let hex = color.trim().replace(/^#/, '');

  if (hex.length === 3) {
    hex = hex.split('').map(ch => ch + ch).join('');
  }

  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;

  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function withAlpha(color: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);

  const rgba = color.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/i);
  if (rgba) {
    return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${a})`;
  }

  const rgb = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/i);
  if (rgb) {
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})`;
  }

  const parsed = hexToRgb(color);
  if (parsed) {
    return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${a})`;
  }

  return color;
}

function pickColor(palette: string[], index: number): string {
  if (palette.length === 0) return '#ffffff';
  return palette[Math.abs(index) % palette.length] ?? palette[0] ?? '#ffffff';
}

export class KineticSigilEffect extends BaseEffect {
  readonly name = 'Kinetic Sigil';

  private timeSec = 0;
  private prevImpact = 0;
  private pulse = 0;
  private fractureSeed = 1;

  private updatePulse(data: AudioData): void {
    const impact = clamp(data.feltImpact ?? 0, 0, 1);
    const rise = Math.max(0, impact - this.prevImpact);
    this.prevImpact = impact;

    if (impact > 0.55 && rise > 0.025) {
      this.pulse = 1;
      this.fractureSeed = (this.fractureSeed * 16807) % 2147483647;
    }

    this.pulse *= 0.84;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.timeSec += 1 / 60;
    this.updatePulse(data);

    const complexity = Math.round(clamp(readNumber(params, 'complexity', 8), 3, 16));
    const radiusParam = clamp(readNumber(params, 'radius', 34), 5, 90);
    const rotationSpeed = readNumber(params, 'rotationSpeed', 0.35);
    const pulseAmount = clamp(readNumber(params, 'pulseAmount', 0.38), 0, 1.5);
    const lineWidth = clamp(readNumber(params, 'lineWidth', 3), 0.5, 16);
    const innerRatio = clamp(readNumber(params, 'innerRatio', 0.28), 0.05, 0.8);
    const arcAmount = clamp(readNumber(params, 'arcAmount', 0.75), 0, 1);
    const fractureAmount = clamp(readNumber(params, 'fractureAmount', 0.42), 0, 1);
    const glow = readBoolean(params, 'glow', true);
    const fracture = readBoolean(params, 'fracture', true);
    const symmetry = readBoolean(params, 'symmetry', true);
    const dots = readBoolean(params, 'dots', true);

    const minSide = Math.min(width, height);
    const baseRadius = minSide * (radiusParam / 100);
    const energy = clamp(data.energySmoothed ?? data.energy ?? 0, 0, 1);
    const centroid = clamp(data.spectralCentroid ?? 0.5, 0, 1);
    const noise = clamp(data.noiseRatio ?? 0, 0, 1);
    const beatFlash = clamp((data.beatStrength ?? 0) * Math.exp(-(data.timeSinceLastBeat ?? 9999) / 180), 0, 1);

    const radius = baseRadius * (1 + energy * 0.22 + this.pulse * pulseAmount);
    const innerRadius = radius * innerRatio;
    const outerJitter = fracture && this.pulse > 0.04 ? this.pulse * fractureAmount * (0.6 + noise * 0.8) : 0;
    const rotation = this.timeSec * rotationSpeed + (data.beatPhase ?? 0) * Math.PI * 0.18;

    const primary = pickColor(palette, 0);
    const secondary = pickColor(palette, 1);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rotation);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = withAlpha(primary, 0.78 + beatFlash * 0.22);
    ctx.fillStyle = withAlpha(primary, 0.9);

    if (glow) {
      ctx.shadowColor = primary;
      ctx.shadowBlur = 16 + this.pulse * 42 + energy * 18;
    }

    // Outer broken/animated rays.
    for (let i = 0; i < complexity; i++) {
      const turn = i / complexity;
      const angle = turn * Math.PI * 2;
      const toneBend = Math.sin(this.timeSec * 1.7 + i * 1.931 + centroid * Math.PI * 2) * 0.06;
      const seedNoise = Math.sin((i + 1) * 12.9898 + this.fractureSeed * 0.0001) * 43758.5453;
      const rand = seedNoise - Math.floor(seedNoise);
      const fractureOffset = outerJitter * (rand - 0.5) * radius;
      const localOuter = radius * (0.78 + centroid * 0.18 + Math.sin(this.timeSec * 2.1 + i) * 0.045) + fractureOffset;
      const localInner = innerRadius * (0.9 + energy * 0.2);

      ctx.strokeStyle = withAlpha(pickColor(palette, i), 0.74 + this.pulse * 0.2);
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle + toneBend) * localInner, Math.sin(angle + toneBend) * localInner);
      ctx.lineTo(Math.cos(angle) * localOuter, Math.sin(angle) * localOuter);
      ctx.stroke();

      if (symmetry) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(-angle - toneBend) * localInner, Math.sin(-angle - toneBend) * localInner);
        ctx.lineTo(Math.cos(-angle) * localOuter, Math.sin(-angle) * localOuter);
        ctx.stroke();
      }

      if (dots) {
        ctx.fillStyle = withAlpha(pickColor(palette, i + 1), 0.85);
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * localOuter, Math.sin(angle) * localOuter, lineWidth * (1.05 + this.pulse * 1.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Inner rings and partial arcs.
    ctx.strokeStyle = withAlpha(secondary, 0.58 + beatFlash * 0.35);
    ctx.lineWidth = lineWidth * 0.75;

    const arcCount = Math.max(2, Math.round(complexity / 2));
    const arcSpan = (Math.PI * 2 / arcCount) * (0.35 + arcAmount * 0.55);
    for (let i = 0; i < arcCount; i++) {
      const start = (i / arcCount) * Math.PI * 2 + this.timeSec * -0.22;
      const r = radius * (0.42 + (i % 2) * 0.13 + energy * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r, start, start + arcSpan);
      ctx.stroke();
    }

    ctx.strokeStyle = withAlpha(primary, 0.5 + this.pulse * 0.35);
    ctx.lineWidth = lineWidth * 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, radius * (0.18 + energy * 0.08), 0, Math.PI * 2);
    ctx.stroke();

    // Impact flash core.
    if (this.pulse > 0.02 || beatFlash > 0.02) {
      const flash = Math.max(this.pulse, beatFlash);
      ctx.fillStyle = withAlpha(primary, flash * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, radius * (0.22 + flash * 0.24), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export const kineticSigilDefinition = {
  ctor: KineticSigilEffect,
  icon: '✦',
  label: { en: 'Kinetic Sigil', ru: 'Кинетический знак' },
  audioBias: { bassBoost: 1.1, trebleBoost: 0.95, speed: 1.0 },
  params: {
    complexity: {
      type: 'number',
      label: { en: 'Complexity', ru: 'Сложность' },
      default: 8,
      min: 3,
      max: 16,
      step: 1,
    },
    radius: {
      type: 'number',
      label: { en: 'Radius', ru: 'Радиус' },
      default: 34,
      min: 5,
      max: 90,
      step: 1,
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 0.35,
      min: -3,
      max: 3,
      step: 0.05,
    },
    pulseAmount: {
      type: 'number',
      label: { en: 'Pulse amount', ru: 'Сила пульса' },
      default: 0.38,
      min: 0,
      max: 1.5,
      step: 0.01,
    },
    lineWidth: {
      type: 'number',
      label: { en: 'Line width', ru: 'Толщина линий' },
      default: 3,
      min: 0.5,
      max: 16,
      step: 0.5,
    },
    innerRatio: {
      type: 'number',
      label: { en: 'Inner radius', ru: 'Внутренний радиус' },
      default: 0.28,
      min: 0.05,
      max: 0.8,
      step: 0.01,
    },
    arcAmount: {
      type: 'number',
      label: { en: 'Arc amount', ru: 'Количество дуг' },
      default: 0.75,
      min: 0,
      max: 1,
      step: 0.01,
    },
    fractureAmount: {
      type: 'number',
      label: { en: 'Fracture amount', ru: 'Сила разлома' },
      default: 0.42,
      min: 0,
      max: 1,
      step: 0.01,
    },
    glow: {
      type: 'boolean',
      label: { en: 'Glow', ru: 'Свечение' },
      default: true,
    },
    fracture: {
      type: 'boolean',
      label: { en: 'Fracture', ru: 'Разлом' },
      default: true,
    },
    symmetry: {
      type: 'boolean',
      label: { en: 'Symmetry', ru: 'Симметрия' },
      default: true,
    },
    dots: {
      type: 'boolean',
      label: { en: 'Dots', ru: 'Точки' },
      default: true,
    },
  },
} satisfies EffectDefinition;
