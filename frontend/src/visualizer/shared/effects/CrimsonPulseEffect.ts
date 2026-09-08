import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

function getPaletteColor(palette: string[], paletteLength: number, i: number): string {
  return palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';
}

const CIRCLE_COUNT = 150;
const WAVE_COUNT = 4;

/**
 * A dense cluster of overlapping, independently rotating/scaling glow circles and comet-tail arcs
 * around the center, with pulsing rings radiating outward in waves — a pure clockwork animation,
 * driven entirely by elapsed time rather than audio (matching the source prompt: "a complex
 * kaleidoscopic effect with pulses of intense red light radiating outward in waves"). Every shape
 * reads only `palette[0]`, so the whole effect is monochromatic by design. Originally an
 * AI-generated custom effect, promoted to a regular registered effect.
 */
export class CrimsonPulseEffect extends BaseEffect {
  readonly name = 'Crimson Pulse';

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
    _params: EffectParams = {},
  ): void {
    this.elapsedSec += data.deltaTime;
    const t = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);
    const color = getPaletteColor(palette, paletteLength, 0);

    const cx = width / 2;
    const cy = height / 2;
    const maxRadius = height * 0.45;
    const baseScale = 0.6 + 0.4 * Math.sin(t * 20);
    const pulse = (Math.sin(t * 15) + 1) / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < CIRCLE_COUNT; i++) {
      const angle = (i / CIRCLE_COUNT) * Math.PI * 8 + t * 6 * (1 + 0.5 * Math.sin(i));
      const radius = maxRadius * (0.3 + 0.7 * ((i % 15) / 15));
      const scale = baseScale * (0.7 + 0.6 * Math.sin(t * 30 + i));
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.rotate(angle * 3 + t * i * 0.1);

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.3);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 1 + 2 * pulse * Math.abs(Math.sin(i * 0.3 + t * 25));
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.25, angle % Math.PI, (angle % Math.PI) + Math.PI * 1.5);
      ctx.stroke();

      ctx.restore();
    }

    for (let w = 0; w < WAVE_COUNT; w++) {
      const waveRadius = (t * 800 + (width / WAVE_COUNT) * w) % maxRadius;
      const alpha = 1 - Math.abs((waveRadius / maxRadius) * 2 - 1);
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * 0.5 * pulse;
      ctx.lineWidth = 3;
      ctx.beginPath();
      // Local (0,0) here IS (cx,cy) on screen — the outer ctx.translate(cx, cy) above already
      // shifted the origin there. Using (cx, cy) again double-translated this ring all the way out
      // to screen position (2cx, 2cy) = (width, height), i.e. the bottom-right corner.
      ctx.arc(0, 0, waveRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}

export const crimsonPulseEffectDefinition = {
  ctor: CrimsonPulseEffect,
  icon: '⊚',
  label: { en: 'Crimson Pulse', ru: 'Багровый пульс' },
  category: 'geometry',
  stateful: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#FF2E4D', '#FF6B57', '#B8001C', '#FFD1D1', '#4A0008'],
} satisfies EffectDefinition;
