import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/** Wraps `v` into [0, m) — plain `%` returns negative results for a negative dividend (JS
 * semantics), which is exactly what a negative `wind` param produces here over a long play time
 * (the drift term grows without bound); an unwrapped negative result would push flakes off the
 * left edge of the canvas permanently once it did. */
function wrap(v: number, m: number): number {
  return ((v % m) + m) % m;
}

function pseudoRandom(seed: number): number {
  let x = (seed * 0x6d2b79f5) | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return ((x < 0 ? ~x + 1 : x) % 1e9) / 1e9;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/**
 * Detailed six-armed dendrite snowflakes drifting and tumbling across the whole frame, each
 * pseudo-randomly seeded by index so preview/export stay identical without storing per-flake
 * state. Originally an AI-generated custom effect, promoted to a regular registered effect.
 *
 * Known heavy: every flake strokes 6 branch arms, so a high `snowflakeCount` is real per-frame
 * cost — flagged for a follow-up perf pass rather than reworked here.
 */
export class SnowflakesEffect extends BaseEffect {
  readonly name = 'Snowflakes';

  private elapsedSec = 0;
  private flashDecay = 0;
  private stateAdvancedInTick = false;

  private advanceState(data: AudioData, params: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.elapsedSec += dt;

    const { active: crossingActive } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);
    if (crossingActive) this.flashDecay = 1;
    else this.flashDecay = Math.max(0, this.flashDecay - dt * 4);
  }

  override tick(data: AudioData, _width: number, _height: number, _palette: string[], params: EffectParams = {}): void {
    this.advanceState(data, params);
    this.stateAdvancedInTick = true;
  }

  override getState(): EffectState {
    return { elapsedSec: this.elapsedSec, flashDecay: this.flashDecay };
  }

  override setState(state: EffectState): void {
    this.elapsedSec = typeof state.elapsedSec === 'number' ? state.elapsedSec : 0;
    this.flashDecay = typeof state.flashDecay === 'number' ? clamp(state.flashDecay, 0, 1) : 0;
    this.stateAdvancedInTick = false;
  }

  /** One beginPath/stroke for all 6 arms instead of 30 (5 segments x 6 arms) — same output,
   * far fewer draw calls per flake. */
  private drawSnowflake(ctx: Ctx2D, x: number, y: number, size: number, rotation: number, opacity: number, color: string): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color;
    ctx.lineWidth = size * 0.06;

    const branchLen = size * 0.3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -size);

      ctx.moveTo(0, -size * 0.3);
      ctx.lineTo(branchLen * 0.5, -size * 0.55);

      ctx.moveTo(0, -size * 0.3);
      ctx.lineTo(-branchLen * 0.5, -size * 0.55);

      ctx.moveTo(0, -size * 0.7);
      ctx.lineTo(branchLen * 0.3, -size * 0.85);

      ctx.moveTo(0, -size * 0.7);
      ctx.lineTo(-branchLen * 0.3, -size * 0.85);

      ctx.rotate(Math.PI / 3);
    }
    ctx.stroke();
    ctx.restore();
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    if (!this.stateAdvancedInTick) this.advanceState(data, params);
    this.stateAdvancedInTick = false;

    const time = this.elapsedSec;
    const snowflakeCount = Math.max(1, Math.round(numParam(params, 'snowflakeCount', 200)));
    const baseSize = numParam(params, 'baseSize', 14);
    const speed = numParam(params, 'speed', 1);
    const wind = numParam(params, 'wind', 0.2);
    const rotationSpeed = numParam(params, 'rotationSpeed', 2);
    const paletteLength = Math.max(1, palette.length);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < snowflakeCount; i++) {
      const pr = pseudoRandom(i + 1);
      const xSeed = pseudoRandom(i + 1000);
      const sizeSeed = pseudoRandom(i + 2000);
      const rotSeed = pseudoRandom(i + 3000);
      const opacitySeed = pseudoRandom(i + 4000);
      const colorSeed = pseudoRandom(i + 5000);

      const xBase = xSeed * width;
      const y = wrap(time * speed * 50 + pr * height * 2, height + baseSize * 4) - baseSize * 2;
      const x = wrap(xBase + wind * time * 100 + Math.sin(time * 2 + pr * 10) * 15, width);

      const size = baseSize * (0.5 + sizeSeed);
      const rotation = wrap(time * rotationSpeed + rotSeed * Math.PI * 2, Math.PI * 2);

      const baseOpacity = 0.3 + opacitySeed * 0.7;
      const pulse = 0.3 + 0.7 * clamp(data.energySmoothed, 0, 1);
      const beatFlash = this.flashDecay * (0.5 + 0.5 * Math.sin(time * 20 + pr * Math.PI * 2));
      const opacity = Math.min(1, baseOpacity * pulse + beatFlash);

      const paletteIndex = Math.floor(colorSeed * paletteLength);
      const color = palette[paletteIndex] || '#ffffff';

      this.drawSnowflake(ctx, x, y, size, rotation, opacity, color);
    }

    ctx.restore();
  }
}

export const snowflakesEffectDefinition = {
  ctor: SnowflakesEffect,
  icon: '❆',
  label: { en: 'Snowflakes', ru: 'Снежинки' },
  category: 'weather',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 0.85, trebleBoost: 1.1, speed: 0.95 },
  defaultPalette: ['#79d2fb', '#c9f2ff'],
  params: {
    snowflakeCount: {
      type: 'number',
      label: { en: 'Snowflakes', ru: 'Снежинок' },
      default: 200,
      min: 20,
      max: 500,
      step: 10,
    },
    baseSize: {
      type: 'number',
      label: { en: 'Base Size', ru: 'Базовый размер' },
      default: 14,
      min: 2,
      max: 30,
      step: 1,
    },
    speed: {
      type: 'number',
      label: { en: 'Fall Speed', ru: 'Скорость падения' },
      default: 1,
      min: 0.1,
      max: 5,
      step: 0.1,
    },
    wind: {
      type: 'number',
      label: { en: 'Wind Drift', ru: 'Снос ветром' },
      default: 0.2,
      min: -1,
      max: 1,
      step: 0.05,
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation Speed', ru: 'Скорость вращения' },
      default: 2,
      min: 0,
      max: 5,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
