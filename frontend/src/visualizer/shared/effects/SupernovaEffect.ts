import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const LAYER_COUNT = 6;
const INNER_CIRCLES_PER_LAYER = 3;
const RING_COUNT = 4;
const STAR_LAYER_COUNT = 3;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

/** Deterministic pseudo-random value from a seed — used instead of the AI original's raw
 * `Math.random()` so preview and exported video render the same particle field every time. */
function pseudoRand(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A dense composition of rotating radial spike layers, pulsating inner haloes, a beat-pulsing
 * central orb, swirling two-tone rings, layered rotating stars, and a flickering particle field —
 * an AI-generated "make it the coolest effect ever" showcase, promoted to a regular registered
 * effect.
 *
 * Three fixes vs. the AI original:
 * - The star block opened `ctx.save()` + `translate(center)` + `rotate(starRotation)`, drew its
 *   star layers in that local frame, then — WITHOUT restoring — went straight into the particle
 *   loop using `centerX + ...`/`centerY + ...` absolute-style coordinates while still inside that
 *   rotated, re-centered transform. That both mis-placed every particle (offset by ~another
 *   centerX/centerY and rotating with the star instead of scattering around a fixed center) and,
 *   since the function never closed that `save()` at all, permanently leaked the rotated transform
 *   onto whatever draws next on this context. Fixed by restoring right after the star layers, so
 *   particles compute in the plain untransformed frame their own coordinates assume.
 * - Dropped the leading `ctx.fillStyle='rgba(0,0,0,0.1)'; ctx.fillRect(...)` "trail" wash: it only
 *   leaves trails if the canvas persists un-cleared between frames, but both render engines clear
 *   each layer's working buffer before calling a generator's `draw()` — so it would've just painted
 *   a faint black tint over whatever's beneath this layer every frame, with no actual trailing.
 *   Real cross-frame trails would need this effect to own a persistent internal accumulator canvas
 *   (the pattern `LiquidBlobEffect`/`FireEffect` use) — out of scope for a straight port.
 * - The particle field used `Math.random()` for per-particle radius — non-deterministic, so
 *   preview and exported video would never render the same particle positions twice. Replaced with
 *   a seeded pseudo-random hash of (particle index, time), matching every other effect here that
 *   needs "looks random" without breaking preview/export reproducibility.
 */
export class SupernovaEffect extends BaseEffect {
  readonly name = 'Supernova';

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

    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = Math.min(centerX, centerY) * 0.9;

    const bass = clamp01(data.bass);
    const mid = clamp01(data.mid);
    const treble = clamp01(data.treble);
    const energy = clamp01(data.energySmoothed);
    const { active: crossingActiveBool } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);
    const beatActive = crossingActiveBool ? 1 : 0;

    const spikeCount = Math.max(3, Math.round(numParam(params, 'spikeCount', 12)));
    const particleCount = Math.max(1, Math.round(numParam(params, 'particleCount', 120)));
    const waveCount = 8 + spikeCount;

    for (let i = 0; i < LAYER_COUNT; i++) {
      const angleOffset = (time * 0.3 + (i * Math.PI * 2) / LAYER_COUNT) * (1 + bass * 3);
      const radius = maxRadius * (0.15 + i * 0.12 + bass * 0.2);
      const pulse = Math.sin(time * 6 + i) * 0.5 + 0.5;
      const baseColor = color(i);

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(angleOffset);

      for (let s = 0; s < waveCount; s++) {
        const spikeAngle = (s / waveCount) * Math.PI * 2;
        const spikeLength = radius * (0.7 + pulse * 0.5) * (0.7 + bass);
        const x = Math.cos(spikeAngle) * spikeLength;
        const y = Math.sin(spikeAngle) * spikeLength;

        const grad = ctx.createRadialGradient(x, y, spikeLength * 0.05, x, y, spikeLength);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(1, 'transparent');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2 + treble * 4;
        ctx.shadowColor = baseColor;
        ctx.shadowBlur = 8 + treble * 20;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      for (let c = 0; c < INNER_CIRCLES_PER_LAYER; c++) {
        const innerRadius = radius * (0.2 + c * 0.15) * (1 + mid * 0.7) * (0.5 + 0.5 * Math.sin(time * 3 + c));
        const gradCircle = ctx.createRadialGradient(0, 0, innerRadius * 0.2, 0, 0, innerRadius);
        gradCircle.addColorStop(0, `rgba(255,255,255,${0.1 + 0.3 * beatActive})`);
        gradCircle.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradCircle;
        ctx.beginPath();
        ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    const orbRadius = maxRadius * (0.08 + 0.06 * energy);
    const orbPulse = 0.3 + 0.7 * (beatActive ? Math.abs(Math.sin(time * 20)) : Math.sin(time * 5) * 0.3 + 0.3);

    const orbGrad = ctx.createRadialGradient(centerX, centerY, orbRadius * 0.1, centerX, centerY, orbRadius);
    orbGrad.addColorStop(0, color(0));
    orbGrad.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.fillStyle = orbGrad;
    ctx.shadowColor = color(0);
    ctx.shadowBlur = 30 * orbPulse;
    ctx.beginPath();
    ctx.arc(centerX, centerY, orbRadius * orbPulse, 0, Math.PI * 2);
    ctx.fill();

    for (let r = 0; r < RING_COUNT; r++) {
      const ringRadius = maxRadius * (0.3 + r * 0.12 + treble * 0.2);
      const ringWidth = 4 + mid * 8;
      const rot = time * (0.2 + r * 0.15) * (1 + bass * 2) * (r % 2 === 0 ? 1 : -1);

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(rot);

      const ringGrad = ctx.createLinearGradient(-ringRadius, 0, ringRadius, 0);
      ringGrad.addColorStop(0, color(r * 2));
      ringGrad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      ringGrad.addColorStop(1, color(r * 2 + 1));

      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = ringWidth;
      ctx.shadowColor = 'white';
      ctx.shadowBlur = 12 * (1 + energy);
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    const starRadiusOuter = maxRadius * (0.25 + bass * 0.3);
    const starRadiusInner = starRadiusOuter * 0.45;
    const starRotation = time * 0.6 * (1 + treble * 3);
    const starPulse = 0.8 + 0.4 * Math.sin(time * 10 + data.onsetStrength * 20);

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(starRotation);
    ctx.lineJoin = 'round';

    for (let layer = 0; layer < STAR_LAYER_COUNT; layer++) {
      const scale = starPulse * (1 - layer * 0.15);
      ctx.beginPath();
      for (let i = 0; i < spikeCount * 2; i++) {
        const angle = (i / (spikeCount * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? starRadiusOuter * scale : starRadiusInner * scale;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      const layerColor = color(layer);
      ctx.strokeStyle = layerColor;
      ctx.lineWidth = 3 + layer * 2 + treble * 3;
      ctx.shadowColor = layerColor;
      ctx.shadowBlur = 10 + layer * 20 * energy;
      ctx.stroke();
    }
    ctx.restore();

    for (let p = 0; p < particleCount; p++) {
      const angle = (p / particleCount) * Math.PI * 2 + time * 0.5 * (1 + (p % 5));
      const radius = maxRadius * (0.3 + 0.7 * pseudoRand(p * 9973 + Math.floor(time * 30)));
      const flicker = 0.5 + 0.5 * Math.sin(time * 30 + p * 12);
      const size = 1 + 2 * flicker * energy * bass;
      const x = centerX + Math.cos(angle) * radius * flicker * (0.5 + treble);
      const y = centerY + Math.sin(angle) * radius * flicker * (0.5 + treble);

      ctx.fillStyle = color(p);
      ctx.globalAlpha = flicker * 0.6 + 0.4 * beatActive;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export const supernovaEffectDefinition = {
  ctor: SupernovaEffect,
  icon: '💫',
  label: { en: 'Supernova', ru: 'Сверхновая' },
  category: 'geometry',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.15, trebleBoost: 1.15, speed: 1.05 },
  params: {
    spikeCount: {
      type: 'number',
      label: { en: 'Spike Count', ru: 'Кол-во лучей' },
      default: 12,
      min: 6,
      max: 20,
      step: 1,
    },
    particleCount: {
      type: 'number',
      label: { en: 'Particle Count', ru: 'Кол-во частиц' },
      default: 120,
      min: 50,
      max: 250,
      step: 1,
    },
  },
} satisfies EffectDefinition;
