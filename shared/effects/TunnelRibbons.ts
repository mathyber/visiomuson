import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

function hexToRgb(hex: string): [number, number, number] {
  const h = parseInt(hex.replace('#', ''), 16);
  return [(h >> 16) & 255, (h >> 8) & 255, h & 255];
}

/** Quadratic bezier point */
function bezier(t: number, p0: number, p1: number, p2: number): number {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
}

/**
 * TunnelRibbons — flowing organic streams converging to the center.
 * Each ribbon is a wavy bezier path rendered as stacked translucent
 * circles, giving a smoky / fluid look.
 */
export class TunnelRibbons extends BaseEffect {
  readonly name = 'Tunnel Ribbons';

  private phase = 0;

  tick(data: AudioData, _width: number, _height: number, _palette: string[]): void {
    const dt = (data.deltaTime ?? 1 / 30) * 30;
    this.phase += (0.018 + data.energy * 0.025) * dt;
  }

  getState(): EffectState { return { phase: this.phase }; }
  setState(state: EffectState): void { this.phase = state.phase as number; }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const cx = width / 2;
    const cy = height / 2;

    const dt = (data.deltaTime ?? 1 / 30) * 30;
    this.phase += (0.018 + data.energy * 0.025) * dt;

    // Ribbon origins: 2 from left edge, 1 from right — converge to center
    const origins: Array<{ x: number; y: number }> = [
      { x: 0,     y: height * 0.22 },   // top-left
      { x: 0,     y: height * 0.78 },   // bottom-left
      { x: width, y: height * 0.5  },   // right-middle
    ];

    const numPoints = 70; // samples along the bezier path

    for (let i = 0; i < origins.length; i++) {
      const { x: sx, y: sy } = origins[i];

      // Frequency band for this ribbon
      const freqStart = Math.floor((i / origins.length) * data.frequencies.length);
      const freqEnd   = Math.floor(((i + 1) / origins.length) * data.frequencies.length);
      let avg = 0;
      for (let f = freqStart; f < freqEnd; f++) avg += data.frequencies[f];
      avg /= (freqEnd - freqStart) || 1;

      // Control point oscillates to create the wave
      const midX = (sx + cx) / 2;
      const midY = (sy + cy) / 2;
      const oscAmp = Math.min(width, height) * (0.18 + avg * 0.12);
      const cpX = midX + Math.sin(this.phase + i * 1.8) * oscAmp;
      const cpY = midY + Math.cos(this.phase * 0.65 + i * 2.3) * oscAmp;

      const colorHex = palette[i % palette.length] ?? '#ffffff';
      const [r, g, b] = hexToRgb(colorHex);

      const beatBoost = crossingActive ? 1.45 : 1.0;
      const baseRadius = (30 + avg * 55) * beatBoost;

      if (crossingActive) {
        ctx.shadowColor = colorHex;
        ctx.shadowBlur  = 18 + avg * 25;
      } else {
        ctx.shadowBlur = 0;
      }

      for (let p = 0; p <= numPoints; p++) {
        const t = p / numPoints;

        // Position along the bezier
        const bx = bezier(t, sx, cpX, cx);
        const by = bezier(t, sy, cpY, cy);

        // Radius: wide at origin, tapers to a point at center
        // Add a subtle secondary wave along the ribbon
        const wave = 1 + Math.sin(t * Math.PI * 4 - this.phase * 3 + i) * 0.18;
        const radius = (1 - t) * baseRadius * wave;
        if (radius < 0.5) continue;

        // Alpha stacks up to form the cloud texture
        const alpha = (0.08 + avg * 0.06) * (0.4 + (1 - t) * 0.6);

        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.fill();
      }
    }

    ctx.shadowBlur = 0;
  }
}

export const tunnelRibbonsEffectDefinition = {
  ctor: TunnelRibbons,
  icon: '⊞',
  label: { en: 'Tunnel Ribbons', ru: 'Тоннель-лента' },
  audioBias: { bassBoost: 0.8, trebleBoost: 0.9, speed: 0.8 },
  stateful: true,
} satisfies EffectDefinition;
