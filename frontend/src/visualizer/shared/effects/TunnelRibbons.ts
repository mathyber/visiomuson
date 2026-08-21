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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Ribbon origins, pushed past the canvas edge (not exactly at x=0/width) so the
 * wide base of each ribbon is off-screen — otherwise its flat starting cap
 * lines up with the frame border and reads as a hard visible edge.
 * ~60% of ribbons start from the left edge, the rest from the right, evenly
 * spaced vertically (matches the original fixed 2-left/1-right layout at count=3).
 */
function buildOrigins(count: number, width: number, height: number): Array<{ x: number; y: number }> {
  const leftCount = Math.max(1, Math.ceil(count * 0.6));
  const rightCount = Math.max(0, count - leftCount);
  const origins: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < leftCount; i++) {
    const t = leftCount === 1 ? 0.5 : i / (leftCount - 1);
    origins.push({ x: -width * 0.15, y: height * (0.22 + t * 0.56) });
  }
  for (let i = 0; i < rightCount; i++) {
    const t = rightCount === 1 ? 0.5 : i / (rightCount - 1);
    origins.push({ x: width * 1.15, y: height * (0.22 + t * 0.56) });
  }
  return origins;
}

/**
 * TunnelRibbons — flowing organic streams converging to the center.
 * Each ribbon is a wavy bezier path rendered as one continuous tapered
 * strip (perpendicular offset from the curve's tangent), so it reads as
 * a smooth ribbon instead of a chain of stamped circles with visible seams.
 */
export class TunnelRibbons extends BaseEffect {
  readonly name = 'Spline Flow';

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

    const ribbonCount = clamp(Math.round(typeof params.ribbonCount === 'number' ? params.ribbonCount : 3), 1, 12);
    const origins = buildOrigins(ribbonCount, width, height);

    const numPoints = 70; // samples along the bezier path
    const resScale = Math.min(width, height) / 1080;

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
      const baseRadius = (30 + avg * 55) * beatBoost * resScale;

      if (crossingActive) {
        ctx.shadowColor = colorHex;
        ctx.shadowBlur  = (18 + avg * 25) * resScale;
      } else {
        ctx.shadowBlur = 0;
      }

      const leftPts: Array<{ x: number; y: number }> = [];
      const rightPts: Array<{ x: number; y: number }> = [];
      const alphas: number[] = [];

      for (let p = 0; p <= numPoints; p++) {
        const t = p / numPoints;

        // Position along the bezier
        const bx = bezier(t, sx, cpX, cx);
        const by = bezier(t, sy, cpY, cy);

        // Tangent of the bezier at t, used to offset left/right edges perpendicular to the curve.
        const tanX = 2 * (1 - t) * (cpX - sx) + 2 * t * (cx - cpX);
        const tanY = 2 * (1 - t) * (cpY - sy) + 2 * t * (cy - cpY);
        const tanLen = Math.hypot(tanX, tanY) || 1;
        const perpX = -tanY / tanLen;
        const perpY = tanX / tanLen;

        // Radius: wide at origin, tapers to a point at center
        // Add a subtle secondary wave along the ribbon
        const wave = 1 + Math.sin(t * Math.PI * 4 - this.phase * 3 + i) * 0.18;
        const radius = Math.max(0, (1 - t) * baseRadius * wave);

        leftPts.push({ x: bx + perpX * radius, y: by + perpY * radius });
        rightPts.push({ x: bx - perpX * radius, y: by - perpY * radius });
        // Alpha stacks up to form the cloud texture
        alphas.push((0.08 + avg * 0.06) * (0.4 + (1 - t) * 0.6));
      }

      for (let p = 0; p < numPoints; p++) {
        const a0 = alphas[p];
        const a1 = alphas[p + 1];
        if (a0 < 0.01 && a1 < 0.01) continue;
        // Gradient endpoints match the neighbouring segments' alpha exactly, so
        // adjacent strip pieces blend continuously instead of showing a seam.
        const grad = ctx.createLinearGradient(
          (leftPts[p].x + rightPts[p].x) / 2, (leftPts[p].y + rightPts[p].y) / 2,
          (leftPts[p + 1].x + rightPts[p + 1].x) / 2, (leftPts[p + 1].y + rightPts[p + 1].y) / 2,
        );
        grad.addColorStop(0, `rgba(${r},${g},${b},${a0})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},${a1})`);

        ctx.beginPath();
        ctx.moveTo(leftPts[p].x, leftPts[p].y);
        ctx.lineTo(leftPts[p + 1].x, leftPts[p + 1].y);
        ctx.lineTo(rightPts[p + 1].x, rightPts[p + 1].y);
        ctx.lineTo(rightPts[p].x, rightPts[p].y);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    ctx.shadowBlur = 0;
  }
}

export const tunnelRibbonsEffectDefinition = {
  ctor: TunnelRibbons,
  icon: '⊞',
  label: { en: 'Spline Flow', ru: 'Сплайн-поток' },
  category: 'perspective',
  fullscreen: true,
  audioBias: { bassBoost: 0.8, trebleBoost: 0.9, speed: 0.8 },
  stateful: true,
  params: {
    ribbonCount: {
      type: 'number',
      label: { en: 'Ribbons', ru: 'Лент' },
      default: 3,
      min: 1,
      max: 12,
      step: 1,
    },
  },
} satisfies EffectDefinition;
