import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

const CONFETTI_COUNT = 150;

/** Ported from a user-saved AI effect (confetti radiating from a centered text label) minus the
 * text — just the radial confetti burst, diamond-shaped pieces spinning outward from center on a
 * per-piece repeating life cycle, sped up by `energySmoothed`. */
export class ConfettiBurstEffect extends BaseEffect {
  readonly name = 'Confetti Burst';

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
    _palette: string[],
    _params: EffectParams = {},
  ): void {
    this.elapsed += clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const t = this.elapsed;
    const cx = width / 2;
    const cy = height / 2;
    const energy = clamp01(data.energySmoothed || 0);

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const angle = (i / CONFETTI_COUNT) * Math.PI * 2;
      const speed = 50 + 100 * energy;
      const life = 3 + 2 * Math.sin(i * 0.1 + t * 2);
      const progress = (t % life) / life;
      const dist = progress * speed * life;
      const x = cx + Math.cos(angle) * dist;
      const y = cy + Math.sin(angle) * dist;
      const size = 3 + 2 * Math.sin(i + t * 5);
      const hue = (i * 360 / CONFETTI_COUNT + t * 180) % 360;
      const alpha = 1 - progress;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(progress * Math.PI * 4 + i);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `hsl(${hue},80%,60%)`;
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.lineTo(0, -size);
      ctx.lineTo(size, 0);
      ctx.lineTo(0, size);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

export const confettiBurstEffectDefinition = {
  ctor: ConfettiBurstEffect,
  icon: '🎊',
  label: { en: 'Confetti Burst', ru: 'Конфетти' },
  category: 'particles',
  audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
  stateful: true,
} satisfies EffectDefinition;
