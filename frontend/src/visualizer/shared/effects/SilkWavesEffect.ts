import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Wavy silk-like strands sweeping diagonally across the frame — shaped by the live waveform and
 * octave bands, with soft bezier light-streaks and kite-shaped sparkle particles layered on top
 * of a screen-blended radial glow. Originally an AI-generated custom effect (Quick Create),
 * promoted to a regular registered effect.
 *
 * One correctness fix vs. the AI original: `energy = data.energySmoothed || data.energy || 0`
 * falls through to the raw (unsmoothed) `energy` field whenever `energySmoothed` is legitimately
 * 0 (silence) — `0` is falsy in JS, so `||` can't tell "genuinely zero" from "missing". Since
 * `energySmoothed` is always a defined number on the real `AudioData`, this now reads it directly
 * with no fallback chain.
 */
export class SilkWavesEffect extends BaseEffect {
  readonly name = 'Silk Waves';

  private elapsedSec = 0;

  override tick(data: AudioData): void {
    this.elapsedSec += data.deltaTime;
  }

  override getState(): EffectState {
    return { elapsedSec: this.elapsedSec };
  }

  override setState(state: EffectState): void {
    this.elapsedSec = typeof state.elapsedSec === 'number' ? state.elapsedSec : 0;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.elapsedSec += data.deltaTime;
    const time = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';

    const bass = data.bass;
    const mid = data.mid;
    const treble = data.treble;
    const energy = data.energySmoothed;
    const onset = data.onsetStrength;
    const { active: crossingActive, level } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);

    const strands = Math.max(8, Math.min(64, Math.round(numParam(params, 'strandCount', 42))));
    const detail = Math.max(10, Math.min(36, Math.round(numParam(params, 'segmentDetail', 26))));
    const glow = Math.max(0, Math.min(1, numParam(params, 'glow', 0.65)));
    const showParticles = typeof params.showParticles === 'boolean' ? params.showParticles : false;

    const bands = data.octaveBands;
    const waveform = data.waveform;
    const diagonal = Math.min(width, height);
    const phase = time * (0.42 + energy * 1.8) + bass * 2.7;

    const colorA = color(0);
    const colorB = color(1);
    const colorC = color(2);
    const colorD = color(3);

    const backgroundGlow = ctx.createRadialGradient(width * 0.5, height * 0.48, 0, width * 0.5, height * 0.48, diagonal * 0.78);
    backgroundGlow.addColorStop(0, colorA);
    backgroundGlow.addColorStop(0.34, colorB);
    backgroundGlow.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.07 + energy * 0.12;
    ctx.fillStyle = backgroundGlow;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = 0.16 + glow * 0.12;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < strands; i++) {
      const ratio = i / Math.max(1, strands - 1);
      const baseY = height * (-0.12 + ratio * 1.24);
      const huePhase = phase + ratio * 5.7;
      const amplitude = height * (0.025 + bass * 0.11 + level * 0.07) * (0.72 + ratio * 0.42);
      const slant = width * (0.1 + ratio * 0.17);

      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, ratio < 0.34 ? colorA : colorB);
      gradient.addColorStop(0.48, ratio < 0.67 ? colorC : colorD);
      gradient.addColorStop(1, ratio < 0.5 ? colorD : colorA);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = diagonal * (0.0012 + glow * 0.0022) * (1 + bass * 1.8);
      ctx.globalAlpha = 0.12 + glow * 0.16 + (1 - ratio) * 0.08;

      ctx.beginPath();
      for (let j = 0; j <= detail; j++) {
        const u = j / detail;
        const x = width * (u * 1.18 - 0.09) + slant * Math.sin(u * 3.4 + huePhase) * 0.18;
        const waveIndex = Math.min(4095, Math.max(0, Math.floor(u * 4095)));
        const sample = waveform.length ? waveform[waveIndex] || 0 : 0;
        const bandIndex = Math.min(29, Math.max(0, Math.floor(ratio * 29)));
        const band = bands.length ? bands[bandIndex] || 0 : 0;
        const y = baseY
          + Math.sin(u * 7.2 + huePhase) * amplitude
          + Math.sin(u * 18 - phase * 1.7 + ratio * 8) * height * (0.008 + treble * 0.035)
          + sample * height * 0.04
          + band * height * 0.055;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (i % 3 === 0) {
        ctx.globalAlpha = 0.08 + onset * 0.15;
        ctx.lineWidth = diagonal * (0.0007 + treble * 0.0015);
        ctx.setLineDash([width * 0.012, width * (0.018 + ratio * 0.025)]);
        ctx.lineDashOffset = -time * width * (0.04 + ratio * 0.08);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.globalAlpha = 0.18 + energy * 0.22 + (crossingActive ? 0.12 : 0);
    for (let k = 0; k < strands; k++) {
      const t = k / strands;
      const x0 = width * (0.03 + t * 0.96);
      const center = height * (0.5 + Math.sin(t * 6.2 - phase) * 0.19);
      const spread = height * (0.13 + mid * 0.16 + Math.sin(t * 4 + phase) * 0.035);

      ctx.strokeStyle = color(k + 2);
      ctx.lineWidth = diagonal * (0.0009 + glow * 0.0014);
      ctx.beginPath();
      ctx.moveTo(x0, center - spread);
      ctx.bezierCurveTo(x0 + width * 0.12, center - spread * 0.35, x0 - width * 0.1, center + spread * 0.35, x0 + width * 0.02, center + spread);
      ctx.stroke();
    }

    if (showParticles) {
      ctx.globalAlpha = 0.24 + onset * 0.32 + level * 0.2;
      for (let n = 0; n < strands; n++) {
        const q = (n + 0.5) / strands;
        const px = width * (0.08 + q * 0.84) + Math.sin(phase * 1.4 + n * 2.1) * width * 0.025;
        const py = height * (0.16 + ((n * 0.618 + time * 0.018) % 1) * 0.68) + Math.cos(phase + n) * height * 0.035;
        const size = diagonal * (0.004 + (bands[n % 30] || 0) * 0.018 + (crossingActive ? 0.006 : 0));

        ctx.fillStyle = color(n);
        ctx.beginPath();
        ctx.moveTo(px, py - size * 2.5);
        ctx.lineTo(px + size * 1.7, py - size * 0.35);
        ctx.lineTo(px + size * 1.1, py + size * 1.9);
        ctx.lineTo(px - size * 1.1, py + size * 1.9);
        ctx.lineTo(px - size * 1.7, py - size * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = colorD;
        ctx.lineWidth = diagonal * 0.001;
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

export const silkWavesEffectDefinition = {
  ctor: SilkWavesEffect,
  icon: '〜',
  label: { en: 'Silk Waves', ru: 'Шёлковые волны' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  usesSpectrum: true,
  audioBias: { bassBoost: 1.05, trebleBoost: 1.1, speed: 1.0 },
  params: {
    strandCount: {
      type: 'number',
      label: { en: 'Strand Count', ru: 'Кол-во нитей' },
      default: 42,
      min: 18,
      max: 64,
      step: 1,
    },
    segmentDetail: {
      type: 'number',
      label: { en: 'Wave Detail', ru: 'Детализация волны' },
      default: 26,
      min: 12,
      max: 36,
      step: 1,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow Intensity', ru: 'Интенсивность свечения' },
      default: 0.65,
      min: 0,
      max: 1,
      step: 0.01,
    },
    showParticles: {
      type: 'boolean',
      label: { en: 'Flying Shapes', ru: 'Летающие фигурки' },
      default: false,
    },
  },
} satisfies EffectDefinition;
