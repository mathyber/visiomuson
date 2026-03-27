import { BaseEffect, type EffectState } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

// Number of color stops used to reproduce the full palette during the flip animation.
const GRADIENT_STOPS = 10;

// Lerp speed per frame toward the flip target (higher = faster snap).
// At 30 fps: 0.35 reaches 95% in ~7 frames (~230 ms) — a crisp "kick" feel.
const FLIP_SPEED = 0.35;

// Cooldown frames after a flip to prevent double-trigger if the same isBeat=true
// audio frame is returned by getAudioData() for two consecutive render frames
// (can happen because audio runs at ~21 Hz while preview renders at 30 fps).
const FLIP_COOLDOWN = 7;

export class GradientFlipEffect extends BaseEffect {
  readonly name = 'Gradient Flip';

  private flipAmount = 0;  // 0 = normal top→bottom, 1 = fully inverted bottom→top
  private flipTarget = 0;
  private cooldown = 0;    // frames remaining before next flip is allowed

  // Advances internal state by one frame without drawing (called by server pre-simulation).
  private advance(data: AudioData): void {
    if (data.isBeat && this.cooldown === 0) {
      this.flipTarget = 1 - this.flipTarget;
      this.cooldown = FLIP_COOLDOWN;
    }
    if (this.cooldown > 0) this.cooldown--;

    // Lerp toward target — fast enough to feel like a kick snap.
    this.flipAmount += (this.flipTarget - this.flipAmount) * FLIP_SPEED;
  }

  tick(data: AudioData, _width: number, _height: number, _palette: string[]): void {
    this.advance(data);
  }

  getState(): EffectState {
    return {
      flipAmount: this.flipAmount,
      flipTarget: this.flipTarget,
      cooldown: this.cooldown,
    };
  }

  setState(state: EffectState): void {
    if (typeof state.flipAmount === 'number') this.flipAmount = state.flipAmount;
    if (typeof state.flipTarget === 'number') this.flipTarget = state.flipTarget;
    if (typeof state.cooldown === 'number') this.cooldown = state.cooldown;
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    this.advance(data);

    // Build a top-to-bottom gradient whose color distribution is mirrored by flipAmount.
    // At flipAmount=0: stop 0 maps to palette start, stop 1 maps to palette end (normal).
    // At flipAmount=1: stop 0 maps to palette end, stop 1 maps to palette start (inverted).
    const gradient = ctx.createLinearGradient(0, 0, 0, height);

    for (let i = 0; i < GRADIENT_STOPS; i++) {
      const pos = i / (GRADIENT_STOPS - 1);            // 0..1 along canvas height
      const paletteT = pos + this.flipAmount * (1 - 2 * pos); // lerps between pos and (1-pos)
      gradient.addColorStop(pos, this.interpolateColor(palette, paletteT));
    }

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  private interpolateColor(palette: string[], t: number): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];

    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (palette.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;

    const c1 = this.hexToRgb(palette[Math.min(idx, palette.length - 1)]);
    const c2 = this.hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);

    const r = Math.round(c1.r + (c2.r - c1.r) * frac);
    const g = Math.round(c1.g + (c2.g - c1.g) * frac);
    const b = Math.round(c1.b + (c2.b - c1.b) * frac);

    return `rgb(${r},${g},${b})`;
  }

  private hexToRgb(hex: string): { r: number; g: number; b: number } {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16),
    };
  }
}
