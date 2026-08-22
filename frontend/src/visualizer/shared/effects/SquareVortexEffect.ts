import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

/** Fallback hues (degrees) used when the layer's palette has fewer than 2 colors to draw from. */
const FALLBACK_HUES = [20, 30, 40, 25, 15];

function hexToHue(hex: string): number {
  const h = hex.replace('#', '').padEnd(6, '0');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let hue: number;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue *= 60;
  return hue < 0 ? hue + 360 : hue;
}

/**
 * A burst of small squares swirling into a vortex, spinning faster/brighter with energy.
 * Originally an AI-generated custom effect, promoted to a regular registered effect.
 */
export class SquareVortexEffect extends BaseEffect {
  readonly name = 'Square Vortex';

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
    const time = this.elapsedSec;

    const density = typeof params.density === 'number' ? params.density : 1;
    const spinMul = typeof params.spinSpeed === 'number' ? params.spinSpeed : 1;
    const grainEnabled = typeof params.grain === 'boolean' ? params.grain : true;

    ctx.save();

    if (grainEnabled) {
      const grainDensity = width * height * 0.00005;
      ctx.fillStyle = 'rgba(0,0,0,0.02)';
      for (let i = 0; i < grainDensity; i++) {
        const x = Math.random() * width;
        const y = Math.random() * height;
        const size = 1 + Math.random() * 1.5;
        ctx.fillRect(x, y, size, size);
      }
    }

    const centerX = width / 2;
    const centerY = height / 2;
    const energy = data.energySmoothed;
    const baseCount = 350 * density;
    const count = Math.min(baseCount + energy * 150 * density, 600 * density);
    const maxRadius = Math.min(width, height) * 0.45;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const spinSpeed = (0.6 + energy * 2.2) * spinMul;
    const brightnessBase = 0.3;
    const brightnessEnergy = energy * 0.7;

    const hues = palette.length > 0 ? palette.map(hexToHue) : FALLBACK_HUES;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 8 + time * spinSpeed * (1 + 0.5 * Math.sin(i * 0.1));
      const radius = maxRadius * (i / count) * (0.3 + 0.7 * Math.abs(Math.sin(time * 0.5 + i)));
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      const size = 4 + 3 * Math.sin(i * 0.5 + time * 6);

      let brightness = brightnessBase + brightnessEnergy * Math.sin(time * 5 + i * 3);
      brightness = Math.min(Math.max(brightness, 0), 1);

      const hue = hues[i % hues.length];
      const saturation = 50 + brightness * 50;
      const lightness = 20 + brightness * 50;
      ctx.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + time * spinSpeed);
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }

    ctx.restore();
  }
}

export const squareVortexEffectDefinition = {
  ctor: SquareVortexEffect,
  icon: '🟫',
  label: { en: 'Square Vortex', ru: 'Вихрь квадратов' },
  category: 'particles',
  stateful: true,
  audioBias: { bassBoost: 0.6, trebleBoost: 0.6, speed: 1.0 },
  params: {
    density: {
      type: 'number',
      label: { en: 'Density', ru: 'Плотность' },
      default: 1,
      min: 0.3,
      max: 2,
      step: 0.1,
    },
    spinSpeed: {
      type: 'number',
      label: { en: 'Spin speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.1,
    },
    grain: {
      type: 'boolean',
      label: { en: 'Grain texture', ru: 'Зерно текстуры' },
      default: true,
    },
  },
} satisfies EffectDefinition;
