import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const STAR_COUNT = 64;
const CORE_SPIKES = 14;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * A single glowing ember at the center of a deep blue-black field, pushing out concentric orange
 * rings and shedding slow drifting sparks — both flare up on every onset/kick/crossing hit.
 * Originally an AI-generated custom effect, promoted to a regular registered effect.
 */
export class EmberRingsEffect extends BaseEffect {
  readonly name = 'Ember Rings';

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

    const cx = width * 0.5;
    const cy = height * 0.5;
    const scale = Math.min(width, height);

    const { level: crossingLevel } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);
    const pulse = Math.max(clamp01(crossingLevel), clamp01(data.onsetStrength), clamp01(data.kick));

    const rings = Math.max(1, Math.round(numParam(params, 'ringCount', 14)));
    const sparks = Math.max(1, Math.round(numParam(params, 'sparkCount', 90)));
    const coreScale = numParam(params, 'coreScale', 1);
    const maxRadius = scale * 0.7;

    ctx.save();

    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, color(0));
    background.addColorStop(0.52, color(1));
    background.addColorStop(1, color(0));
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color(1);
    for (let s = 0; s < STAR_COUNT; s++) {
      const sx = width * (0.03 + ((s * 0.6180339887) % 0.94));
      const sy = height * (0.04 + ((s * 0.3819660113) % 0.92));
      const ss = height * (0.0007 + (s % 4) * 0.00045);
      ctx.fillRect(sx, sy, ss, ss);
    }

    for (let r = 0; r < rings; r++) {
      const phase = (time * (0.055 + 0.1 * pulse) + r / rings) % 1;
      const radius = maxRadius * (0.035 + Math.pow(phase, 0.82) * 0.965);
      const wobble = 1 + 0.025 * Math.sin(time * 1.7 + r * 2.3);
      const ringGradient = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
      ringGradient.addColorStop(0, color(2));
      ringGradient.addColorStop(0.48, color(2 + r));
      ringGradient.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = (0.12 + 0.52 * (1 - phase) + pulse * 0.35) * (1 - phase * 0.25);
      ctx.strokeStyle = ringGradient;
      ctx.lineWidth = scale * (0.0015 + 0.003 * (1 - phase) + pulse * 0.002);
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * wobble, radius * (0.58 + 0.08 * Math.sin(r * 1.9 + time)), Math.sin(time * 0.13 + r) * 0.18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha *= 0.38;
      ctx.lineWidth *= 3.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * wobble, radius * (0.58 + 0.08 * Math.sin(r * 1.9 + time)), Math.sin(time * 0.13 + r) * 0.18, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < sparks; i++) {
      const seed = i * 12.9898 + 4.1414;
      const angle = (seed % 6.283185307) + time * (0.018 + (i % 7) * 0.002) * (i % 2 ? 1 : -1);
      const travel = (((seed * 0.731 + time * (0.018 + (i % 11) * 0.0015)) % 1) + 1) % 1;
      const launch = scale * (0.08 + ((i % 13) / 13) * 0.16);
      const distance = launch + travel * scale * (0.28 + ((i % 9) / 9) * 0.62) * (0.72 + 0.65 * pulse);
      const x = cx + Math.cos(angle) * distance * 1.1;
      const y = cy + Math.sin(angle) * distance * 0.66;
      const tail = scale * (0.008 + 0.025 * (1 - travel) + 0.012 * pulse);
      const px = x - Math.cos(angle) * tail;
      const py = y - Math.sin(angle) * tail * 0.66;

      ctx.globalAlpha = (0.08 + 0.62 * (1 - travel) + pulse * 0.35) * (0.55 + 0.45 * Math.sin(i * 2.7 + time));
      ctx.strokeStyle = color(2 + i);
      ctx.lineWidth = scale * (0.0012 + 0.0025 * (1 - travel) + pulse * 0.0015);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.globalAlpha *= 0.65;
      ctx.fillStyle = color(3);
      ctx.fillRect(x - scale * 0.0025, y - scale * 0.0025, scale * (0.004 + pulse * 0.004), scale * (0.004 + pulse * 0.004));
    }

    const core = scale * (0.018 + 0.022 * pulse) * coreScale;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, core * 6);
    glow.addColorStop(0, color(4));
    glow.addColorStop(0.16, color(3));
    glow.addColorStop(0.45, color(2));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5 + 0.4 * pulse;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, core * 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = color(2);
    ctx.beginPath();
    for (let q = 0; q < CORE_SPIKES; q++) {
      const a = -Math.PI * 0.5 + (q * Math.PI * 2) / CORE_SPIKES;
      const rr = core * (0.68 + 0.32 * Math.sin(q * 3.1 + time * 3.2) + 0.13 * Math.sin(q * 7 + time));
      const xx = cx + Math.cos(a) * rr;
      const yy = cy + Math.sin(a) * rr * 1.22;
      if (q === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = color(4);
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(cx - core * 0.3, cy + core * 0.58);
    ctx.bezierCurveTo(cx - core * 0.7, cy + core * 0.05, cx - core * 0.2, cy - core * 0.78, cx, cy - core * 1.25);
    ctx.bezierCurveTo(cx + core * 0.08, cy - core * 0.55, cx + core * 0.7, cy - core * 0.2, cx + core * 0.32, cy + core * 0.62);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

export const emberRingsEffectDefinition = {
  ctor: EmberRingsEffect,
  icon: '❂',
  label: { en: 'Ember Rings', ru: 'Угольные кольца' },
  category: 'light',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.15, trebleBoost: 0.9, speed: 0.9 },
  defaultPalette: ['#02040a', '#0a1630', '#ff6a00', '#ffb347', '#fff2c8'],
  params: {
    ringCount: {
      type: 'number',
      label: { en: 'Ring Count', ru: 'Кол-во колец' },
      default: 14,
      min: 6,
      max: 18,
      step: 1,
    },
    sparkCount: {
      type: 'number',
      label: { en: 'Spark Count', ru: 'Кол-во искр' },
      default: 90,
      min: 30,
      max: 120,
      step: 1,
    },
    coreScale: {
      type: 'number',
      label: { en: 'Ember Scale', ru: 'Размер уголька' },
      default: 1,
      min: 0.6,
      max: 1.5,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
