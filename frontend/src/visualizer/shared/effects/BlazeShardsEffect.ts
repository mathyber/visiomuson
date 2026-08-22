import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

function lerp(a: number, b: number, x: number): number {
  return a + (b - a) * x;
}

/**
 * A flickering flame core shedding spinning glass-like shards that leave glowing trails
 * dissolving into scattered sparks. Originally an AI-generated custom effect, promoted to a
 * regular registered effect.
 */
export class BlazeShardsEffect extends BaseEffect {
  readonly name = 'Blaze Shards';

  private elapsedSec = 0;

  tick(data: AudioData): void {
    this.elapsedSec += data.deltaTime;
  }

  getState(): EffectState {
    return { elapsedSec: this.elapsedSec };
  }

  setState(state: EffectState): void {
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
    const t = this.elapsedSec;

    const flameCount = Math.max(1, Math.floor(typeof params.flameCount === 'number' ? params.flameCount : 220));
    const shardCount = Math.max(1, Math.floor(typeof params.shardCount === 'number' ? params.shardCount : 180));

    const cx = width / 2;
    const cy = height / 2;
    const maxRadius = Math.min(width, height) * 0.4;
    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[i % paletteLength] ?? '#ffffff';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const flameShape = (x: number, y: number, scale: number, phase: number, alpha: number): void => {
      ctx.beginPath();
      const spikes = 5 + Math.floor(3 * Math.sin(phase * 3));
      const angleStep = (Math.PI * 2) / spikes;
      for (let i = 0; i <= spikes; i++) {
        const angle = i * angleStep;
        const r = scale * (0.7 + 0.3 * Math.sin(phase * 15 + i * 5 + t * 20));
        const px = x + Math.cos(angle) * r;
        const py = y + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = color(0);
      ctx.globalAlpha = alpha * 0.4;
      ctx.shadowColor = color(1);
      ctx.shadowBlur = 15 * alpha;
      ctx.fill();
      ctx.globalAlpha = alpha * 0.8;
      ctx.strokeStyle = color(1);
      ctx.lineWidth = 1.2 * alpha;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    };

    const shardShape = (x: number, y: number, angle: number, scale: number, alpha: number): void => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const len = scale * lerp(8, 25, Math.abs(Math.sin(angle * 7 + t * 30)));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, scale * 2);
      ctx.lineTo(len * 0.7, scale * 4);
      ctx.lineTo(0, scale * 3);
      ctx.closePath();
      ctx.fillStyle = color(2);
      ctx.globalAlpha = alpha * 0.7;
      ctx.shadowColor = color(3);
      ctx.shadowBlur = 10 * alpha;
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color(3);
      ctx.lineWidth = 0.8 * alpha;
      ctx.stroke();
      ctx.restore();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    };

    const drawSparks = (): void => {
      const sparkCount = 180;
      for (let i = 0; i < sparkCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * maxRadius;
        const px = cx + Math.cos(angle) * radius;
        const py = cy + Math.sin(angle) * radius;
        const size = Math.random() * 1.2 + 0.3;
        ctx.beginPath();
        ctx.fillStyle = color(3);
        ctx.globalAlpha = 0.12 * Math.random() * Math.max(data.energySmoothed, 0.3);
        ctx.shadowColor = color(3);
        ctx.shadowBlur = 6;
        ctx.arc(px, py, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      }
    };

    for (let i = 0; i < flameCount; i++) {
      const angle = (i / flameCount) * Math.PI * 2 + t * 3 + Math.sin(i * 13 + t * 8) * 0.3;
      const radius = maxRadius * 0.3 * (0.7 + 0.3 * Math.sin(i * 19 + t * 5));
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius * 1.2;
      const scale = lerp(12, 28, Math.sin(i * 7 + t * 10) * 0.5 + 0.5);
      const alpha = 0.5 + 0.5 * Math.sin(i * 11 + t * 25);
      flameShape(x, y, scale, angle + data.energy * 10, alpha * data.bass);
    }

    const trailLength = 25;
    const trailAlphaDecay = 0.04;
    for (let i = 0; i < shardCount; i++) {
      const baseAngle = (i / shardCount) * Math.PI * 2 + t * 12;
      const spinSpeed = 15 + 20 * Math.sin(i * 5 + t * 10);
      const progress = (t * spinSpeed + i * 7) % trailLength;
      for (let j = 0; j < trailLength; j++) {
        const posFact = (progress + j) / trailLength;
        const angle = baseAngle + posFact * spinSpeed * 0.05;
        const dist = lerp(maxRadius * 0.5, maxRadius * 1.3, posFact);
        const x = cx + Math.cos(angle) * dist;
        const y = cy + Math.sin(angle) * dist;
        const alpha = (1 - posFact) * trailAlphaDecay * 10 * (1 - j / trailLength) * data.treble;
        const scale = lerp(2.5, 8, 1 - j / trailLength);
        if (alpha > 0.01) shardShape(x, y, angle + posFact * 10, scale, alpha);
      }
    }

    drawSparks();

    ctx.restore();
  }
}

export const blazeShardsEffectDefinition = {
  ctor: BlazeShardsEffect,
  icon: '✴',
  label: { en: 'Blaze Shards', ru: 'Пылающие осколки' },
  adminOnly: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#ff2a00', '#ff6a00', '#ff3800', '#ffb347', '#660000'],
  params: {
    flameCount: {
      type: 'number',
      label: { en: 'Flame Count', ru: 'Число языков пламени' },
      default: 220,
      min: 50,
      max: 220,
      step: 1,
    },
    shardCount: {
      type: 'number',
      label: { en: 'Shard Count', ru: 'Число осколков' },
      default: 180,
      min: 50,
      max: 180,
      step: 1,
    },
  },
} satisfies EffectDefinition;
