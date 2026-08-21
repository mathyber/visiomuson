import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

export class StarburstRingEffect extends BaseEffect {
  readonly name = 'Starburst Ring';

  private elapsedSec = 0;
  private spinAccum = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const particleCount = Math.round(clamp(numParam(params, 'particleCount', 180), 50, 220));
    const bassLevel = clamp(data.bass || 0, 0.01, 1);
    const midLevel = clamp(data.mid || 0, 0.01, 1);
    const trebleLevel = clamp(data.treble || 0, 0.01, 1);
    const energy = clamp(data.energy || 0, 0.01, 1);

    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    this.elapsedSec += dt;
    const time = this.elapsedSec;

    // Accumulate the extra spike-rotation offset frame-by-frame (rate * dt) instead of
    // multiplying the ever-growing elapsed-time clock by the instantaneous energy reading —
    // that multiplication makes identical per-frame audio jitter produce a bigger rotation jump
    // the longer playback runs, so the spikes look calm early on and increasingly frantic later
    // (same bug as RotatingCubeEffect's phase used to have).
    this.spinAccum += (0.2 + 0.3 * energy) * dt;

    const maxRadius = Math.min(width, height) * 0.5;
    const resScale = Math.min(width, height) / 1080;
    const paletteLength = Math.max(1, palette.length);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.85;

    for (let i = 0; i < particleCount; i++) {
      const angleBase = (i / particleCount) * Math.PI * 2 + time * 0.5;
      const radiusNoise = 0.5 + 0.5 * Math.sin(time * 3 + i * 0.7);
      const radius = maxRadius * radiusNoise * (0.3 + 0.7 * bassLevel);
      const x = Math.cos(angleBase) * radius;
      const y = Math.sin(angleBase) * radius;

      const spikeCount = 3 + Math.floor(5 * trebleLevel);
      const spikeLength = (20 + 30 * midLevel) * resScale;
      const baseRadius = (10 + 15 * bassLevel) * resScale;
      const rotation = angleBase + this.spinAccum;

      const color = palette[i % paletteLength] ?? '#ffffff';

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.beginPath();
      for (let j = 0; j < spikeCount * 2; j++) {
        const r = j % 2 === 0 ? baseRadius + spikeLength : baseRadius;
        const a = (Math.PI * j) / spikeCount;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();

      const grad = ctx.createRadialGradient(0, 0, baseRadius * 0.2, 0, 0, baseRadius + spikeLength);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12 * energy * resScale;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
}

export const starburstRingEffectDefinition = {
  ctor: StarburstRingEffect,
  icon: '✺',
  label: { en: 'Starburst Ring', ru: 'Звёздное кольцо' },
  category: 'particles',
  audioBias: { bassBoost: 1.4, trebleBoost: 1.2, speed: 1.0 },
  defaultPalette: ['#ff00cc', '#00ffee', '#ffaa00', '#32ff7e', '#ff4670', '#9f00ff', '#00ffd2'],
  params: {
    particleCount: {
      type: 'number',
      label: { en: 'Particle Count', ru: 'Количество частиц' },
      default: 180,
      min: 50,
      max: 220,
      step: 10,
    },
  },
} satisfies EffectDefinition;
