import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const POINTS_PER_RIBBON = 100;
const BASE_SPEED = 15;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function flickerAlpha(t: number, phase: number): number {
  return 0.6 + 0.4 * Math.sin(50 * t + phase * 10) + 0.4 * Math.sin(90 * t + phase * 20);
}

/** Deterministic pseudo-random value from a seed — used instead of the AI original's raw
 * `Math.random()` so preview and exported video render the same ember burst every time. */
function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Twisting, folding ribbons sweeping through the frame with faint trailing dust, periodically
 * scattering into flickering pixels that fade out like embers. Originally an AI-generated custom
 * effect, promoted to a regular registered effect.
 *
 * Fixes vs. the AI original:
 * - Ribbon strokes were hardcoded to `hsl(0..30, 100%, 60%)` — a fixed red-to-orange hue range
 *   that completely ignored the layer's palette, so picking any other palette had zero effect on
 *   the ribbons themselves (only the shadow/trail/burst color read `palette[0]`). Ribbons now
 *   cycle through the palette by index like every other multi-instance effect in this codebase;
 *   `defaultPalette` below reproduces the original's red-ember hue range for anyone who doesn't
 *   change it.
 * - The ember burst used `Math.random()` for position — non-deterministic, so preview and
 *   exported video would never render the same burst twice. Replaced with a seeded pseudo-random
 *   hash of (pixel index, time).
 * - Dropped two dead helpers the AI original declared but never called (`lerp`, `easeInOut`), and
 *   simplified `flickAlpha`'s double negation to the equivalent direct `flickerAlpha(...)`.
 *
 * The AI original also read nothing but `data.time` — no bass/energy/onset at all, so it never
 * actually reacted to the music playing. `energy` now drives the overall motion speed, `bass`
 * thickens/brightens the ribbons, and `onset` punches up the ember bursts.
 */
export class EmberRibbonsEffect extends BaseEffect {
  readonly name = 'Ember Ribbons';

  private elapsedSec = 0;

  override tick(data: AudioData, _width: number, _height: number, _palette: string[], params: EffectParams = {}): void {
    const dt = Math.max(1 / 240, Math.min(0.2, data.deltaTime || 1 / 30));
    const energy = clamp01(data.energySmoothed);
    const speed = numParam(params, 'speed', 1);
    const energyReactivity = numParam(params, 'energyReactivity', 1);
    this.elapsedSec += dt * speed * (1 + energy * energyReactivity);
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
    const dt = Math.max(1 / 240, Math.min(0.2, data.deltaTime || 1 / 30));
    const energy = clamp01(data.energySmoothed);
    const bass = clamp01(data.bass);
    const onset = clamp01(data.onsetStrength);

    const ribbonCount = Math.max(1, Math.round(numParam(params, 'ribbonCount', 7)));
    const speed = numParam(params, 'speed', 1);
    const energyReactivity = numParam(params, 'energyReactivity', 1);
    const bassReactivity = numParam(params, 'bassReactivity', 1);
    const trailAlpha = numParam(params, 'trailAlpha', 0.1);
    const showBurst = typeof params.showBurst === 'boolean' ? params.showBurst : true;
    const burstCount = Math.max(1, Math.round(numParam(params, 'burstCount', 80)));
    const burstIntensity = numParam(params, 'burstIntensity', 1);

    this.elapsedSec += dt * speed * (1 + energy * energyReactivity);
    const t = this.elapsedSec;

    const paletteLength = Math.max(1, palette.length);
    const color = (i: number) => palette[((i % paletteLength) + paletteLength) % paletteLength] ?? '#ffffff';
    const emberColor = color(0);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = emberColor;
    ctx.shadowBlur = 6 + bass * bassReactivity * 10;
    ctx.globalAlpha = 1;

    const ribbonPoint = (r: number, i: number): { x: number; y: number; progress: number; angle: number } => {
      const progress = (i / POINTS_PER_RIBBON + BASE_SPEED * t * 0.1 + r * 0.3) % 1;
      const angle = progress * Math.PI * 4;
      const x = width * 0.5 + Math.sin(angle) * width * 0.4 * Math.sin(t * 3 + r) + Math.cos(t * 2 + r) * r * 8;
      const y = height * 0.5 + Math.cos(angle) * height * 0.3 * Math.cos(t * 3 + r) + Math.sin(t * 2 + r) * r * 6;
      return { x, y, progress, angle };
    };

    // Each ribbon's points are reused below for both the stroke and the trailing dust — computed
    // once here instead of calling ribbonPoint(r, i) twice (was a redundant sin/cos pass per point).
    const ribbonPoints: ReturnType<typeof ribbonPoint>[][] = [];
    for (let r = 0; r < ribbonCount; r++) {
      const row: ReturnType<typeof ribbonPoint>[] = [];
      for (let i = 0; i < POINTS_PER_RIBBON; i++) {
        row.push(ribbonPoint(r, i));
      }
      ribbonPoints.push(row);
    }

    for (let r = 0; r < ribbonCount; r++) {
      ctx.strokeStyle = color(r);
      ctx.lineWidth = 3 + 2 * Math.sin(t * 10 + r) + bass * bassReactivity * 3;
      ctx.beginPath();
      for (let i = 0; i < POINTS_PER_RIBBON; i++) {
        const { x, y } = ribbonPoints[r][i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.globalAlpha = trailAlpha;
    ctx.fillStyle = emberColor;
    for (let r = 0; r < ribbonCount; r++) {
      for (let i = 0; i < POINTS_PER_RIBBON; i++) {
        const { x, y, progress, angle } = ribbonPoints[r][i];
        const rawSize = 1 + 2 * Math.sin(progress * Math.PI * 8 + t * 20 + r);
        const sizeX = Math.abs(rawSize * 0.5);
        const sizeY = Math.abs(rawSize * 0.25);
        ctx.beginPath();
        ctx.ellipse(x, y, sizeX, sizeY, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (showBurst) {
      ctx.globalAlpha = 1;
      const onsetBoost = 1 + onset * burstIntensity;
      for (let i = 0; i < burstCount; i++) {
        const phase = (i / burstCount) * 6.28;
        const flickAlpha = Math.min(1, flickerAlpha(t, phase) * Math.pow(Math.max(0, 1 - ((t * 3) % 1)), 3) * onsetBoost);
        if (flickAlpha > 0) {
          const radius = width * 0.5 * pseudoRand(i * 7919 + Math.floor(t * 20));
          const angle = pseudoRand(i * 104729 + Math.floor(t * 20)) * Math.PI * 2;
          const x = width * 0.5 + Math.cos(angle + phase) * radius;
          const y = height * 0.5 + Math.sin(angle + phase) * radius;
          ctx.globalAlpha = flickAlpha;
          ctx.fillStyle = emberColor;
          const size = 1.5 * (1 + burstIntensity * 0.4);
          ctx.fillRect(x, y, size, size);
        }
      }
    }

    ctx.restore();
  }
}

export const emberRibbonsEffectDefinition = {
  ctor: EmberRibbonsEffect,
  icon: '➰',
  label: { en: 'Ember Ribbons', ru: 'Огненные ленты' },
  category: 'light',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 0.9, speed: 1.0 },
  defaultPalette: ['#ff3333', '#ff5533', '#ff7733', '#ff9933', '#ff6644'],
  params: {
    ribbonCount: {
      type: 'number',
      label: { en: 'Ribbon Count', ru: 'Кол-во лент' },
      default: 7,
      min: 6,
      max: 40,
      step: 1,
    },
    speed: {
      type: 'number',
      label: { en: 'Speed', ru: 'Скорость' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.1,
    },
    energyReactivity: {
      type: 'number',
      label: { en: 'Speed (energy)', ru: 'Скорость (энергия)' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.1,
    },
    bassReactivity: {
      type: 'number',
      label: { en: 'Glow (bass)', ru: 'Свечение (бас)' },
      default: 1,
      min: 0,
      max: 3,
      step: 0.1,
    },
    trailAlpha: {
      type: 'number',
      label: { en: 'Trail Density', ru: 'Плотность следа' },
      default: 0.1,
      min: 0,
      max: 0.4,
      step: 0.01,
    },
    showBurst: {
      type: 'boolean',
      label: { en: 'Ember Bursts', ru: 'Вспышки угольков' },
      default: true,
    },
    burstCount: {
      type: 'number',
      label: { en: 'Burst Particle Count', ru: 'Кол-во частиц вспышки' },
      default: 80,
      min: 20,
      max: 160,
      step: 5,
      visibleWhen: { field: 'showBurst', equals: true },
    },
    burstIntensity: {
      type: 'number',
      label: { en: 'Burst Intensity (onset)', ru: 'Сила вспышки (удар)' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.1,
      visibleWhen: { field: 'showBurst', equals: true },
    },
  },
} satisfies EffectDefinition;
