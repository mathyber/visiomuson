import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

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

/** Ported from a user-saved AI effect (a dense neon backdrop behind a row of spiky glowing
 * bars) minus everything but those bars — a waveform/octave-band-driven row of diamond spikes
 * along the center line, each a palette color with a glow, swaying and pulsing with the beat. */
export class SpikyBarsEffect extends BaseEffect {
  readonly name = 'Spiky Bars';

  private elapsed = 0;

  override tick(data: AudioData): void {
    this.elapsed += clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
  }

  override getState(): EffectState {
    return { elapsed: this.elapsed };
  }

  override setState(state: EffectState): void {
    if (typeof state.elapsed === 'number') this.elapsed = state.elapsed;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.elapsed += clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const t = this.elapsed;
    const colors = palette.length > 0 ? palette : ['#00f5ff', '#18ff8b', '#fff000', '#ff4bd8'];
    const bars = Math.round(clamp(numParam(params, 'barCount', 140), 24, 180));
    const glow = clamp01(numParam(params, 'glow', 0.7));
    const energy = clamp01((data.energySmoothed || 0) * 0.7 + (data.bass || 0) * 0.2 + (data.kick || 0) * 0.1);
    const crossing = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const onset = clamp01(crossing.active ? crossing.level : (data.onsetStrength || 0));
    const pulse = 1 + energy * 0.08 + onset * 0.12;
    const waveLen = data.waveform.length;
    const bandLen = data.octaveBands.length;
    const barW = width / bars;
    const barsMinus1 = Math.max(1, bars - 1);
    const fillAlpha = 0.5 + glow * 0.35;
    const midY = height * 0.5;

    // Bars are grouped by `i % colors.length` (typically 4-8 groups) instead of drawn one by
    // one: `shadowBlur` is by far the most expensive part of this draw (a per-shape CPU blur),
    // and every bar in a group shares the same fill color, stroke color (a fixed offset of the
    // group's color) and shadow settings anyway. `globalCompositeOperation: 'lighter'` is
    // additive and order-independent, so batching each group's diamonds into one path + one
    // fill()/stroke() call is pixel-identical to the old per-bar loop, just far fewer expensive
    // shadowed draw calls (~colors.length instead of ~bars).
    const groups: number[][] = Array.from({ length: colors.length }, () => []);
    for (let i = 0; i < bars; i++) {
      const x = width * (i + 0.5) / bars;
      const u = i / barsMinus1;
      const raw = waveLen > 0 ? Math.abs(data.waveform[Math.floor(u * (waveLen - 1))] || 0) : 0;
      const band = bandLen > 0 ? data.octaveBands[Math.floor(u * (bandLen - 1))] || 0 : 0;
      const envelope = Math.min(1, raw * 1.8 + band * 0.75 + energy * 0.12);
      const edge = Math.pow(Math.sin(Math.PI * u), 0.32);
      const rhythm = 0.78 + 0.22 * Math.sin(t * 3.2 + i * 0.17);
      const h = height * (0.018 + edge * rhythm * (0.07 + envelope * 0.34) * pulse);
      const lean = Math.sin(t * 1.2 + i * 0.3) * width * 0.0012;
      groups[i % colors.length].push(x, h, lean);
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowBlur = height * (0.012 + glow * 0.025);
    ctx.lineWidth = height * 0.001;

    for (let g = 0; g < groups.length; g++) {
      const bar = groups[g];
      if (bar.length === 0) continue;

      ctx.beginPath();
      for (let k = 0; k < bar.length; k += 3) {
        const x = bar[k];
        const h = bar[k + 1];
        const lean = bar[k + 2];
        ctx.moveTo(x - barW * 0.3, midY - h * 0.35);
        ctx.lineTo(x - barW * 0.12 + lean, midY - h);
        ctx.lineTo(x + barW * 0.12 + lean, midY - h * 0.82);
        ctx.lineTo(x + barW * 0.3, midY - h * 0.22);
        ctx.lineTo(x + barW * 0.3, midY + h * 0.22);
        ctx.lineTo(x + barW * 0.12 + lean, midY + h * 0.82);
        ctx.lineTo(x - barW * 0.12 + lean, midY + h);
        ctx.lineTo(x - barW * 0.3, midY + h * 0.35);
        ctx.closePath();
      }

      const fillColor = colors[g];
      ctx.shadowColor = fillColor;
      ctx.fillStyle = fillColor;
      ctx.globalAlpha = fillAlpha;
      ctx.fill();

      ctx.strokeStyle = colors[(g + 1) % colors.length];
      ctx.globalAlpha = 0.9;
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const spikyBarsEffectDefinition = {
  ctor: SpikyBarsEffect,
  icon: '▤',
  label: { en: 'Spiky Bars', ru: 'Шипастые полосы' },
  category: 'signal',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 0.9, speed: 1 },
  defaultPalette: 'neon',
  params: {
    barCount: {
      type: 'number',
      label: { en: 'Detail', ru: 'Детализация' },
      default: 140,
      min: 24,
      max: 180,
      step: 1,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0.7,
      min: 0,
      max: 1,
      step: 0.01,
    },
  },
} satisfies EffectDefinition;
