import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const SEGMENT_COUNT = 100;
const BASE_RADIUS_RATIO = 0.25;
const AMPLITUDE_RATIO = 0.35;

export class CircularSpectrum extends BaseEffect {
  readonly name = 'Circular Spectrum';
  private rotation = 0;

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const useOctaveBands = typeof params.useOctaveBands === 'boolean' ? params.useOctaveBands : true;
    const rotate = typeof params.rotate === 'boolean' ? params.rotate : true;
    const spectrumPower = typeof params.spectrumPower === 'number' ? params.spectrumPower : 2.2;
    const sourceData = useOctaveBands ? data.octaveBands : data.frequencies;
    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const baseRadius = minDim * BASE_RADIUS_RATIO;
    const maxAmp = minDim * AMPLITUDE_RATIO;

    if (rotate) {
      this.rotation += data.isBeat ? 0.008 : 0.004;
    } else {
      this.rotation = 0;
    }

    const angleStep = (Math.PI * 2) / SEGMENT_COUNT;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rotation);

    // Draw mirrored (both halves)
    for (let mirror = 0; mirror < 2; mirror++) {
      const mirrorSign = mirror === 0 ? 1 : -1;

      for (let i = 0; i < SEGMENT_COUNT; i++) {
        const freqPos = (i / SEGMENT_COUNT) * sourceData.length;
        const freqIndex = Math.floor(freqPos);
        const freqFrac = freqPos - freqIndex;
        const idx0 = Math.min(freqIndex, sourceData.length - 1);
        const idx1 = Math.min(freqIndex + 1, sourceData.length - 1);
        const rawValue = sourceData[idx0] * (1 - freqFrac) + sourceData[idx1] * freqFrac;
        const value = Math.min(1, Math.pow(Math.max(0, rawValue), spectrumPower));

        if (value <= 0) continue;

        const angle = i * angleStep * mirrorSign;
        const outerRadius = baseRadius + value * maxAmp;

        const colorT = i / SEGMENT_COUNT;
        const color = this.interpolateColor(palette, colorT);

        // Draw filled segment from base circle to outer point
        ctx.beginPath();
        ctx.moveTo(
          Math.cos(angle) * baseRadius,
          Math.sin(angle) * baseRadius,
        );
        ctx.lineTo(
          Math.cos(angle) * outerRadius,
          Math.sin(angle) * outerRadius,
        );

        // Gradient: dark at base → full color at tip (opacity-free)
        const gx1 = Math.cos(angle) * baseRadius;
        const gy1 = Math.sin(angle) * baseRadius;
        const gx2 = Math.cos(angle) * outerRadius;
        const gy2 = Math.sin(angle) * outerRadius;

        const gradient = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
        gradient.addColorStop(0, this.dim(color, 0.15));
        gradient.addColorStop(1, color);

        ctx.strokeStyle = gradient;
        ctx.lineWidth = Math.max(1, (Math.PI * 2 * baseRadius) / SEGMENT_COUNT * 0.7);
        ctx.stroke();
      }
    }

    // Draw the base circle
    const glowColor = this.interpolateColor(palette, 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
    ctx.strokeStyle = this.dim(glowColor, 0.6);
    ctx.lineWidth = 2;
    ctx.stroke();

    if (data.isBeat) {
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius + data.energy * maxAmp * 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = this.dim(glowColor, 0.5);
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.restore();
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

  private dim(color: string, factor: number): string {
    const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
    if (!m) return color;
    return `rgb(${Math.round(+m[1]*factor)},${Math.round(+m[2]*factor)},${Math.round(+m[3]*factor)})`;
  }
}

export const circularSpectrumEffectDefinition = {
  ctor: CircularSpectrum,
  icon: '●',
  label: { en: 'Circular', ru: 'Круговой спектр' },
  audioBias: { bassBoost: 0.8, trebleBoost: 0.8, speed: 0.9 },
  params: {
    rotate: {
      type: 'boolean',
      label: { en: 'Rotate', ru: 'Кручение' },
      default: true,
    },
    useOctaveBands: {
      type: 'boolean',
      label: { en: 'Octave bands (musical)', ru: 'Октавные полосы' },
      default: true,
    },
    spectrumPower: {
      type: 'number',
      label: { en: 'Spectrum Contrast', ru: 'Контраст спектра' },
      default: 2.2,
      min: 1,
      max: 4,
      step: 0.1,
    },
    spectrumFloorCut: {
      type: 'number',
      label: { en: 'Spectrum floor cut', ru: 'Подрезка низа спектра' },
      default: 0.5,
      min: 0,
      max: 0.9,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
