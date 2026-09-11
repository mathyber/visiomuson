import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D, Gradient } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const COLS = 20;
const ROWS = 12;
const SPIKES = 7;
const WAVE_SPEED = 10; // cells/sec
const WAVE_THICKNESS = 1.5; // cells

// Picker-preview grid (see params.__previewMode below) — same reasoning as
// GridShardsEffect.ts's PREVIEW_GRID_COLS/ROWS: a hovered picker card renders at 854x480 then
// downscales to a ~180x100 thumbnail, so the full 240-cell density buys nothing there.
const PREVIEW_COLS = 10;
const PREVIEW_ROWS = 6;

/** Gaussian bump peaking where `dist` (cells from center) matches the wavefront position at
 * time `t` — an expanding ring of intensity moving outward from the grid's center cell. */
function wavefrontIntensity(dist: number, t: number): number {
  const wavePos = t * WAVE_SPEED;
  const diff = dist - wavePos;
  return Math.exp(-(diff * diff) / (2 * WAVE_THICKNESS * WAVE_THICKNESS));
}

/**
 * A grid of spiky-star bursts, each cell's intensity driven by an outward wavefront from the
 * grid's center plus a beat-level pulse — re-triggers on every crossing hit.
 * Originally an AI-generated custom effect, promoted to a regular registered effect.
 */
export class GridBurstEffect extends BaseEffect {
  readonly name = 'Grid Burst';

  private elapsedSec = 0;

  // Reused CanvasGradient objects for the spike fill, keyed by a quantized radius bucket.
  // Every active cell (up to COLS*ROWS = 240/frame, and most go active at once on a beat
  // hit as the wavefront sweeps the grid) would otherwise call createRadialGradient with
  // near-identical stops every frame — cache it instead, same approach as
  // CoolCircleEffect's ringGradientCache. Cleared whenever the fill colors change.
  private spikeGradientCache = new Map<number, Gradient>();
  private spikeGradientKey = '';

  private getSpikeGradient(ctx: Ctx2D, radius: number, fill0: string, fill1: string): Gradient {
    const key = `${fill0}|${fill1}`;
    if (key !== this.spikeGradientKey) {
      this.spikeGradientCache.clear();
      this.spikeGradientKey = key;
    }
    const bucket = Math.round(radius);
    const cached = this.spikeGradientCache.get(bucket);
    if (cached) return cached;

    const grad = ctx.createRadialGradient(0, 0, bucket * 0.4 * 0.2, 0, 0, bucket);
    grad.addColorStop(0, fill0);
    grad.addColorStop(0.7, fill1);
    grad.addColorStop(1, 'rgba(255,102,0,0)');
    this.spikeGradientCache.set(bucket, grad);
    return grad;
  }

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

    const previewMode = params.__previewMode === true;
    const cols = previewMode ? PREVIEW_COLS : COLS;
    const rows = previewMode ? PREVIEW_ROWS : ROWS;

    const cellW = width / cols;
    const cellH = height / rows;
    const { level: beatLevel } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);

    const maxExplosionRadius = Math.min(cellW, cellH) * 0.5;
    const centerX = cols / 2;
    const centerY = rows / 2;

    const spikeFill0 = palette[0] || '#ffcc00';
    const spikeFill1 = palette[1] || '#ff6600';
    const spikeStroke = palette[2] || '#ff3300';

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = x + 0.5;
        const cy = y + 0.5;

        const pulse = Math.max(0, Math.sin(time * Math.PI * 4 - Math.hypot(cx - centerX, cy - centerY) * 1.5));
        const baseIntensity = beatLevel * pulse;
        const waveIntensity = wavefrontIntensity(Math.hypot(cx - centerX + 0.5, cy - centerY + 0.5), time);
        const intensity = Math.min(1, baseIntensity + waveIntensity * beatLevel);

        if (intensity < 0.01) continue;

        const px = x * cellW + cellW / 2;
        const py = y * cellH + cellH / 2;
        const radius = maxExplosionRadius * intensity;

        const spikeLength = radius * 0.8;
        const innerRadius = radius * 0.4;
        const angleOffset = time * 4 + (x + y) * 0.5;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angleOffset);

        ctx.fillStyle = this.getSpikeGradient(ctx, radius, spikeFill0, spikeFill1);
        ctx.strokeStyle = spikeStroke;
        ctx.lineWidth = Math.max(1, 2 * intensity);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        ctx.beginPath();
        for (let i = 0; i < SPIKES * 2; i++) {
          const angle = (i * Math.PI) / SPIKES;
          const r = i % 2 === 0 ? spikeLength : innerRadius;
          const xPos = Math.cos(angle) * r;
          const yPos = Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(xPos, yPos);
          else ctx.lineTo(xPos, yPos);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }
    }
  }
}

export const gridBurstEffectDefinition = {
  ctor: GridBurstEffect,
  icon: '❊',
  label: { en: 'Grid Burst', ru: 'Взрыв сетки' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.0, speed: 1.0 },
  defaultPalette: ['#ffcc00', '#ff6600', '#ff3300'],
} satisfies EffectDefinition;
