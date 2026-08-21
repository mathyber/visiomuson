import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

/**
 * NeonOrbital — concentric neon ellipses viewed at a perspective angle,
 * simulating a tilted disc of glowing rings (like Saturn's rings from the side).
 * The whole disc slowly rotates; bass pulses the radii; beats flash brightness.
 */
export class NeonOrbitalEffect extends BaseEffect {
  readonly name = 'Neon Orbital';

  private phase = 0;
  private beatFlash = 0;

  tick(data: AudioData, _w: number, _h: number, _p: string[]): void {
    this.phase += 0.004 + data.energySmoothed * 0.012;
    if (data.crossings[0]?.active) {
      this.beatFlash = 1;
    } else {
      this.beatFlash = Math.max(0, this.beatFlash - 0.055);
    }
  }

  getState(): EffectState {
    return { phase: this.phase, beatFlash: this.beatFlash };
  }

  setState(state: EffectState): void {
    this.phase = state.phase as number;
    this.beatFlash = state.beatFlash as number;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    // Advance state (mirrors tick)
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    this.phase += 0.004 + data.energySmoothed * 0.012;
    if (crossingActive) {
      this.beatFlash = 1;
    } else {
      this.beatFlash = Math.max(0, this.beatFlash - 0.055);
    }

    // Solid black background (glow creates the ambient)
    ctx.fillStyle = '#00000000';
    ctx.fillRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2;
    const baseSize = Math.min(width, height);
    const resScale = baseSize / 1080;

    // How "flat" the ellipses are — 0.3 ≈ viewing the disc at ~17° from edge-on
    const perspective = 0.30 + Math.sin(this.phase * 0.07) * 0.03;

    // Slow tilt rotation of the whole disc (diagonal orientation like in reference)
    const tiltAngle = -0.28 + Math.sin(this.phase * 0.05) * 0.06;

    const rawRings = typeof params.rings === 'number' ? params.rings : 4;
    const numRings = Math.max(1, Math.min(16, Math.round(rawRings)));
    const minRx = baseSize * 0.07;
    const maxRx = baseSize * 0.44;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tiltAngle);

    for (let i = 0; i < numRings; i++) {
      const t = numRings === 1 ? 0.5 : i / (numRings - 1); // 0 = innermost, 1 = outermost

      // Ellipse radii
      const rx = minRx + (maxRx - minRx) * t;
      const ry = rx * perspective;

      // Bass-driven pulse: all rings breathe together
      const pulse = 1 + data.bass * 0.14 + this.beatFlash * 0.07;
      const rxf = rx * pulse;
      const ryf = ry * pulse;

      // Slight Y stagger per ring to give a "coil viewed from side" depth cue
      const yStagger = (t - 0.5) * baseSize * 0.035;

      // Slow horizontal drift — simulates 3D rotation of the disc plane
      const xDrift = Math.sin(this.phase * 0.35 + i * 0.22) * rxf * 0.055;

      const color = palette[i % palette.length] ?? '#00ff88';

      // Line weight: inner rings bolder
      const baseWeight = (1.5 + (1 - t) * 2.5) * resScale;
      const lineWeight = baseWeight + (this.beatFlash * 2.5 + data.bass * 2.5) * resScale;

      // Alpha: inner rings more opaque
      const alpha = 0.5 + (1 - t) * 0.5;

      ctx.save();

      // ── Bloom pass (wide, soft outer glow) ─────────────────────────
      ctx.globalAlpha = alpha * 0.25;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWeight * 4;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(xDrift, yStagger, rxf, ryf, 0, 0, Math.PI * 2);
      ctx.stroke();

      // ── Glow pass (medium halo) ──────────────────────────────────────
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = lineWeight * 1.8;
      ctx.shadowBlur = (22 + this.beatFlash * 28 + data.bass * 18) * resScale;
      ctx.shadowColor = color;
      ctx.beginPath();
      ctx.ellipse(xDrift, yStagger, rxf, ryf, 0, 0, Math.PI * 2);
      ctx.stroke();

      // ── Core pass (bright thin line at center of ring) ───────────────
      ctx.globalAlpha = alpha * 0.9 + this.beatFlash * 0.1;
      ctx.lineWidth = Math.max(0.8, lineWeight * 0.45);
      ctx.strokeStyle = blendToWhite(color, 0.55 + this.beatFlash * 0.3);
      ctx.shadowBlur = 8 * resScale;
      ctx.beginPath();
      ctx.ellipse(xDrift, yStagger, rxf, ryf, 0, 0, Math.PI * 2);
      ctx.stroke();

      // ── Rotating hot spot ────────────────────────────────────────────
      // Each ring has its own angular speed; inner rings spin faster.
      // Speed multiplier: ring 0 → 1.8×, ring N-1 → 0.6×
      const spotSpeed = 1.8 - t * 1.2;
      const spotAngle = this.phase * spotSpeed + i * (Math.PI * 2 / numRings) * 1.7;

      // Arc half-span: grows with audio energy so it "fattens" on loud moments
      const halfSpan = 0.18 + data.energy * 0.45 + this.beatFlash * 0.25;

      const spotWhite = blendToWhite(color, 0.75 + this.beatFlash * 0.2);

      // Soft bloom around the spot
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWeight * 5;
      ctx.shadowBlur = (35 + data.energy * 30) * resScale;
      ctx.shadowColor = color;
      ctx.beginPath();
      ctx.ellipse(xDrift, yStagger, rxf, ryf, 0, spotAngle - halfSpan, spotAngle + halfSpan);
      ctx.stroke();

      // Bright core of the spot
      ctx.globalAlpha = alpha * 0.95 + this.beatFlash * 0.05;
      ctx.strokeStyle = spotWhite;
      ctx.lineWidth = Math.max(1.5, lineWeight * 0.9);
      ctx.shadowBlur = (18 + data.energy * 20) * resScale;
      ctx.shadowColor = spotWhite;
      ctx.beginPath();
      ctx.ellipse(xDrift, yStagger, rxf, ryf, 0, spotAngle - halfSpan * 0.5, spotAngle + halfSpan * 0.5);
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }
}

/**
 * Interpolates a hex/rgb color toward white by `amount` (0=original, 1=white).
 * Used to create a bright hot core inside the neon glow.
 */
function blendToWhite(color: string, amount: number): string {
  // Fast path: parse 3-or-6-digit hex
  const m = /^#([0-9a-f]{3,6})$/i.exec(color.trim());
  if (!m) return color;
  const hex = m[1]!;
  const full = hex.length === 3
    ? hex.split('').map(c => c + c).join('')
    : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const a = Math.min(1, Math.max(0, amount));
  const lerp = (v: number) => Math.round(v + (255 - v) * a);
  return `rgb(${lerp(r)},${lerp(g)},${lerp(b)})`;
}

export const neonOrbitalEffectDefinition = {
  ctor: NeonOrbitalEffect,
  icon: '⬭',
  label: { en: 'Neon Orbital', ru: 'Неон-орбита' },
  category: 'geometry',
  audioBias: { bassBoost: 1.3, trebleBoost: 0.5, speed: 0.6 },
  stateful: true,
  params: {
    rings: {
      type: 'number',
      label: { en: 'Rings count', ru: 'Количество колец' },
      default: 4,
      min: 1,
      max: 16,
      step: 1,
    },
  },
} satisfies EffectDefinition;
