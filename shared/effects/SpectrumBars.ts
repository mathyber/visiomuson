import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const DEFAULT_BAR_DENSITY = 10; // pixels per bar at reference width (1280px)
const BAR_GAP_RATIO = 0.25;
const DEFAULT_CORNER_RADIUS = 3;

export class SpectrumBars extends BaseEffect {
  readonly name = 'Spectrum Bars';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const barDensity = typeof params.barDensity === 'number' ? params.barDensity : DEFAULT_BAR_DENSITY;
    const mirrorBars = typeof params.mirrorBars === 'boolean' ? params.mirrorBars : false;
    const cornerRadius = typeof params.cornerRadius === 'number' ? params.cornerRadius : DEFAULT_CORNER_RADIUS;

    const BAR_COUNT = Math.max(64, Math.min(512, Math.round(width / barDensity)));
    const brightness = data.isBeat ? 1.4 : 1.0;
    const totalWidth = width / BAR_COUNT;
    const barWidth = totalWidth * (1 - BAR_GAP_RATIO);
    const gap = totalWidth * BAR_GAP_RATIO;

    const freqStep = Math.floor(data.frequencies.length / BAR_COUNT);

    for (let i = 0; i < BAR_COUNT; i++) {
      const freqIndex = Math.min(i * freqStep, data.frequencies.length - 1);
      const value = Math.min(1, data.frequencies[freqIndex] * brightness);

      if (value <= 0) continue;

      const x = i * totalWidth + gap / 2;

      if (mirrorBars) {
        const barHeight = value * height * 0.45;
        const centerY = height / 2;
        const gradientUp = ctx.createLinearGradient(x, centerY, x, centerY - barHeight);
        gradientUp.addColorStop(0, this.interpolateColor(palette, 0));
        gradientUp.addColorStop(0.5, this.interpolateColor(palette, 0.5));
        gradientUp.addColorStop(1, this.interpolateColor(palette, 1));
        ctx.fillStyle = gradientUp;
        this.roundedRect(ctx, x, centerY - barHeight, barWidth, barHeight, cornerRadius);
        ctx.fill();
        const gradientDown = ctx.createLinearGradient(x, centerY, x, centerY + barHeight);
        gradientDown.addColorStop(0, this.interpolateColor(palette, 0));
        gradientDown.addColorStop(0.5, this.interpolateColor(palette, 0.5));
        gradientDown.addColorStop(1, this.interpolateColor(palette, 1));
        ctx.fillStyle = gradientDown;
        this.roundedRectBottom(ctx, x, centerY, barWidth, barHeight, cornerRadius);
        ctx.fill();
      } else {
        const barHeight = value * height * 0.9;
        const y = height - barHeight;
        const gradient = ctx.createLinearGradient(x, height, x, y);
        gradient.addColorStop(0, this.interpolateColor(palette, 0));
        gradient.addColorStop(0.5, this.interpolateColor(palette, 0.5));
        gradient.addColorStop(1, this.interpolateColor(palette, 1));
        ctx.fillStyle = gradient;
        this.roundedRect(ctx, x, y, barWidth, barHeight, cornerRadius);
        ctx.fill();
      }
    }
  }

  private roundedRectBottom(
    ctx: Ctx2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y);
    ctx.closePath();
  }

  private roundedRect(
    ctx: Ctx2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const scaled = t * (palette.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;

    const c1 = this.hexToRgb(palette[Math.min(idx, palette.length - 1)]);
    const c2 = this.hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);

    const r = Math.round(c1.r + (c2.r - c1.r) * frac);
    const g = Math.round(c1.g + (c2.g - c1.g) * frac);
    const b = Math.round(c1.b + (c2.b - c1.b) * frac);

    return `rgb(${r},${g},${b})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16),
    };
  }
}

export const spectrumBarsEffectDefinition = {
  ctor: SpectrumBars,
  icon: '\u258A',
  label: { en: 'Spectrum Bars', ru: '\u0421\u043f\u0435\u043a\u0442\u0440 (\u0441\u0442\u043e\u043b\u0431\u0446\u044b)' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.6, speed: 1.0 },
  params: {
    barDensity: {
      type: 'number',
      label: { en: 'Bar density', ru: '\u041f\u043b\u043e\u0442\u043d\u043e\u0441\u0442\u044c \u0441\u0442\u043e\u043b\u0431\u0446\u043e\u0432' },
      default: 10,
      min: 4,
      max: 40,
      step: 1,
    },
    mirrorBars: {
      type: 'boolean',
      label: { en: 'Mirror bars', ru: '\u0417\u0435\u0440\u043a\u0430\u043b\u043e' },
      default: false,
    },
    cornerRadius: {
      type: 'number',
      label: { en: 'Corner radius', ru: '\u0421\u043a\u0440\u0443\u0433\u043b\u0435\u043d\u0438\u0435' },
      default: 3,
      min: 0,
      max: 20,
      step: 1,
    },
  },
} satisfies EffectDefinition;
