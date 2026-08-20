import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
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

export class ParticleCascadeEffect extends BaseEffect {
  readonly name = 'Particle Cascade';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const particleCount = Math.round(clamp(numParam(params, 'particleCount', 50), 50, 220));
    const bass = clamp01(data.bass || 0);
    const mid = clamp01(data.mid || 0);
    const treble = clamp01(data.treble || 0);
    const energy = clamp01(data.energySmoothed || 0);
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Speed/radius scale with audio; hue slowly cycles over elapsed time.
    const maxSpeed = 200 + energy * 400;
    const maxRadius = 3 + 15 * bass;
    const baseHue = (time * 40) % 360;
    const paletteLength = Math.max(1, palette.length);

    for (let i = 0; i < particleCount; i++) {
      const t = i / particleCount;

      // Base position drifts diagonally from the top-left corner to the bottom-right, with an
      // organic sin/cos wobble layered on top driven by treble/mid.
      const xBase = t * width;
      const yBase = t * height;
      const noiseX = Math.sin(time * 2 + i * 12.345) * 30 * treble;
      const noiseY = Math.cos(time * 2.5 + i * 7.89) * 30 * mid;
      const x = xBase + noiseX;
      const y = yBase + noiseY;

      const angle = t * Math.PI * 4 + time * 3 + (crossingActive ? Math.sin(i) * Math.PI : 0);
      const speed = maxSpeed * (0.5 + 0.5 * Math.sin(time * 10 + i));
      const vx = Math.cos(angle) * speed * 0.001;
      const vy = Math.sin(angle) * speed * 0.001;

      const radius = maxRadius * (0.5 + 0.5 * Math.sin(time * 10 + i)) * (crossingActive ? 1.5 : 1);

      const baseColorIndex = Math.floor(t * palette.length) % paletteLength;
      const baseColor = palette[baseColorIndex] ?? '#ffffff';
      const hue = (baseHue + i * 10) % 360;

      // Soft glow halo.
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 3);
      glow.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.8)`);
      glow.addColorStop(0.5, `hsla(${hue}, 100%, 50%, 0.3)`);
      glow.addColorStop(1, `hsla(${hue}, 100%, 40%, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius * 3, 0, Math.PI * 2);
      ctx.fill();

      // Bright core.
      ctx.beginPath();
      ctx.fillStyle = baseColor;
      ctx.shadowColor = baseColor;
      ctx.shadowBlur = radius * 4;
      ctx.arc(x + vx * 2, y + vy * 2, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Organic multi-segment outline around the particle.
      ctx.beginPath();
      const segments = 5 + Math.floor(5 * bass);
      for (let s = 0; s <= segments; s++) {
        const angleSeg = (s / segments) * Math.PI * 2;
        const r = radius * (1 + 0.5 * Math.sin(time * 12 + i * 5 + s * 4));
        const px = x + Math.cos(angleSeg) * r;
        const py = y + Math.sin(angleSeg) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 1 + bass * 2;
      ctx.stroke();
    }

    // Sweeping layered arcs from the top-left corner toward the bottom-right.
    const arcCount = 6;
    for (let i = 0; i < arcCount; i++) {
      const progress = i / arcCount;
      const centerX = progress * width;
      const centerY = progress * height;
      const maxRadiusArc = Math.min(width, height) * 0.5 * (0.2 + 0.8 * (1 - progress));
      const arcRadius = maxRadiusArc * (0.5 + 0.5 * Math.sin(time * 2 + i));
      const hue = (baseHue + i * 60) % 360;

      const arcGlow = ctx.createRadialGradient(centerX, centerY, arcRadius * 0.1, centerX, centerY, arcRadius);
      arcGlow.addColorStop(0, `hsla(${hue}, 100%, 80%, 0.6)`);
      arcGlow.addColorStop(1, `hsla(${hue}, 100%, 40%, 0)`);

      ctx.strokeStyle = arcGlow;
      ctx.lineWidth = 3 + 3 * bass;
      ctx.beginPath();
      ctx.arc(centerX, centerY, arcRadius, Math.PI * 0.5, Math.PI * 1.5);
      ctx.shadowColor = palette[i % paletteLength] ?? '#ffffff';
      ctx.shadowBlur = 10 * bass;
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const particleCascadeEffectDefinition = {
  ctor: ParticleCascadeEffect,
  icon: '✳',
  label: { en: 'Particle Cascade', ru: 'Каскад частиц' },
  category: 'particles',
  audioBias: { bassBoost: 1.3, trebleBoost: 1.1, speed: 1.0 },
  params: {
    particleCount: {
      type: 'number',
      label: { en: 'Particle Count', ru: 'Количество частиц' },
      default: 50,
      min: 50,
      max: 220,
      step: 10,
    },
  },
} satisfies EffectDefinition;
