import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

type BlinkStyle = 'solid' | 'barsVertical' | 'barsHorizontal' | 'checker' | 'radial' | 'gradient';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toStyle(value: unknown): BlinkStyle {
  if (
    value === 'solid'
    || value === 'barsVertical'
    || value === 'barsHorizontal'
    || value === 'checker'
    || value === 'radial'
    || value === 'gradient'
  ) {
    return value;
  }
  return 'solid';
}

export class PaletteBlinkEffect extends BaseEffect {
  readonly name = 'Palette Blink';

  private flashTimeSec = 0;
  private flashIndex = 0;

  private update(data: AudioData, params: EffectParams = {}): void {
    const holdMs = typeof params.holdMs === 'number' ? params.holdMs : 120;
    const cycleColors = typeof params.cycleColors === 'boolean' ? params.cycleColors : true;
    const dt = clamp(Number.isFinite(data.deltaTime) ? data.deltaTime : 1 / 30, 1 / 240, 0.2);

    this.flashTimeSec = Math.max(0, this.flashTimeSec - dt);
    const { active: trigger } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    if (!trigger) return;

    this.flashTimeSec = Math.max(0.01, holdMs / 1000);
    if (cycleColors) this.flashIndex += 1;
  }

  tick(data: AudioData, _width: number, _height: number, _palette: string[], params: EffectParams = {}): void {
    this.update(data, params);
  }

  getState(): EffectState {
    return {
      flashTimeSec: this.flashTimeSec,
      flashIndex: this.flashIndex,
    };
  }

  setState(state: EffectState): void {
    if (typeof state.flashTimeSec === 'number') this.flashTimeSec = state.flashTimeSec;
    if (typeof state.flashIndex === 'number') this.flashIndex = state.flashIndex;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.update(data, params);
    if (this.flashTimeSec <= 0) return; // Off state stays transparent.

    const style = toStyle(params.style);
    const colors = palette.length > 0 ? palette : ['#ffffff'];

    if (style === 'solid') {
      this.drawSolid(ctx, width, height, colors);
      return;
    }
    if (style === 'barsVertical') {
      this.drawBars(ctx, width, height, colors, true);
      return;
    }
    if (style === 'barsHorizontal') {
      this.drawBars(ctx, width, height, colors, false);
      return;
    }
    if (style === 'checker') {
      this.drawChecker(ctx, width, height, colors);
      return;
    }
    if (style === 'gradient') {
      const angleDeg = typeof params.angle === 'number' ? params.angle : 45;
      this.drawGradient(ctx, width, height, colors, angleDeg);
      return;
    }
    this.drawRadial(ctx, width, height, colors);
  }

  private colorAt(colors: string[], offset: number): string {
    const len = colors.length;
    const idx = ((offset % len) + len) % len;
    return colors[idx] ?? '#ffffff';
  }

  private drawSolid(ctx: Ctx2D, width: number, height: number, colors: string[]): void {
    ctx.fillStyle = this.colorAt(colors, this.flashIndex);
    ctx.fillRect(0, 0, width, height);
  }

  private drawBars(ctx: Ctx2D, width: number, height: number, colors: string[], vertical: boolean): void {
    const stripes = Math.max(colors.length, 2);
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = this.colorAt(colors, this.flashIndex + i);
      if (vertical) {
        const x0 = Math.round((i / stripes) * width);
        const x1 = Math.round(((i + 1) / stripes) * width);
        ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
      } else {
        const y0 = Math.round((i / stripes) * height);
        const y1 = Math.round(((i + 1) / stripes) * height);
        ctx.fillRect(0, y0, width, Math.max(1, y1 - y0));
      }
    }
  }

  private drawChecker(ctx: Ctx2D, width: number, height: number, colors: string[]): void {
    const cellsX = Math.max(4, Math.min(16, colors.length * 2));
    const cellsY = Math.max(3, Math.round(cellsX * (height / Math.max(1, width))));
    const cellW = width / cellsX;
    const cellH = height / cellsY;

    for (let y = 0; y < cellsY; y++) {
      for (let x = 0; x < cellsX; x++) {
        ctx.fillStyle = this.colorAt(colors, this.flashIndex + x + y * 2);
        ctx.fillRect(Math.floor(x * cellW), Math.floor(y * cellH), Math.ceil(cellW), Math.ceil(cellH));
      }
    }
  }

  private drawRadial(ctx: Ctx2D, width: number, height: number, colors: string[]): void {
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.hypot(width, height);
    const slices = Math.max(3, colors.length);
    const spin = this.flashIndex * 0.18;

    for (let i = 0; i < slices; i++) {
      const a0 = spin + (i / slices) * Math.PI * 2;
      const a1 = spin + ((i + 1) / slices) * Math.PI * 2;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, a0, a1);
      ctx.closePath();
      ctx.fillStyle = this.colorAt(colors, this.flashIndex + i);
      ctx.fill();
    }
  }

  private drawGradient(ctx: Ctx2D, width: number, height: number, colors: string[], angleDeg: number): void {
    const angle = (angleDeg * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const len = Math.hypot(width, height);
    const dx = Math.cos(angle) * len * 0.5;
    const dy = Math.sin(angle) * len * 0.5;
    const gradient = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);

    if (colors.length === 1) {
      gradient.addColorStop(0, this.colorAt(colors, this.flashIndex));
      gradient.addColorStop(1, this.colorAt(colors, this.flashIndex));
    } else {
      for (let i = 0; i < colors.length; i++) {
        const t = i / (colors.length - 1);
        gradient.addColorStop(t, this.colorAt(colors, this.flashIndex + i));
      }
    }

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
}

export const paletteBlinkEffectDefinition = {
  ctor: PaletteBlinkEffect,
  icon: '⚡',
  label: {
    en: 'Palette Blink',
    ru: 'Цветовое мигание',
  },
  category: 'beat',
  fullscreen: true,
  audioBias: {
    bassBoost: 1.2,
    trebleBoost: 1.0,
    speed: 1.3,
  },
  stateful: true,
  params: {
    style: {
      type: 'select',
      label: { en: 'Style', ru: 'Стиль' },
      default: 'solid',
      options: [
        { value: 'solid', label: { en: 'Solid', ru: 'Сплошной' } },
        { value: 'barsVertical', label: { en: 'Vertical Bars', ru: 'Вертикальные полосы' } },
        { value: 'barsHorizontal', label: { en: 'Horizontal Bars', ru: 'Горизонтальные полосы' } },
        { value: 'checker', label: { en: 'Checker', ru: 'Шахматка' } },
        { value: 'radial', label: { en: 'Radial', ru: 'Радиальный' } },
        { value: 'gradient', label: { en: 'Gradient', ru: 'Градиент' } },
      ],
    },
    angle: {
      type: 'number',
      label: { en: 'Angle', ru: 'Угол' },
      default: 45,
      min: 0,
      max: 360,
      step: 1,
      visibleWhen: { field: 'style', equals: 'gradient' },
    },
    holdMs: {
      type: 'number',
      label: { en: 'Flash Duration (ms)', ru: 'Длительность вспышки (мс)' },
      default: 120,
      min: 30,
      max: 500,
      step: 10,
    },
    cycleColors: {
      type: 'boolean',
      label: { en: 'Cycle Colors', ru: 'Сменять цвета' },
      default: true,
    },
  },
} satisfies EffectDefinition;
