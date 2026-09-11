import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

const GRID_COLS = 18;
const GRID_ROWS = 10;
const SHARDS_PER_CELL = 7;
// Picker-preview grid (see params.__previewMode below) — this effect's cell/shard density is
// fixed regardless of canvas size, so a hovered picker card (rendered at 854x480, then
// downscaled to a ~180x100 thumbnail — see VisualPickerPreviewCanvas.tsx) pays full production
// shadowBlur cost for detail that gets thrown away at display size anyway. Cut both densities
// (~6x fewer shadowBlur calls total) only for that preview path — real rendering is untouched.
const PREVIEW_GRID_COLS = 9;
const PREVIEW_GRID_ROWS = 5;
const PREVIEW_SHARDS_PER_CELL = 4;
const EXPLOSION_DURATION = 0.4;
const MIN_VISIBLE_EXPLOSION = 0.01;

/** Deterministic per-(cell, shard) pseudo-random value — a pure function instead of the closure
 * the AI original allocated fresh per cell (180 short-lived closures/frame). */
function pseudoRand(seed: number, offset: number): number {
  const x = Math.sin(seed + offset * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A grid of cells firing radiating shard lines and a pulsing glow, strongest near screen center,
 * fading out over 0.4s after every beat. Originally an AI-generated custom effect, promoted to a
 * regular registered effect.
 */
export class GridShardsEffect extends BaseEffect {
  readonly name = 'Grid Shards';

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

    const previewMode = params.__previewMode === true;
    const gridCols = previewMode ? PREVIEW_GRID_COLS : GRID_COLS;
    const gridRows = previewMode ? PREVIEW_GRID_ROWS : GRID_ROWS;
    const shardsPerCell = previewMode ? PREVIEW_SHARDS_PER_CELL : SHARDS_PER_CELL;

    const cellWidth = width / gridCols;
    const cellHeight = height / gridRows;
    const { active: beatActive, level: beatLevel } = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);

    // Loop-invariant — doesn't depend on row/col, so compute it once instead of 180x/frame.
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const maxDist = Math.sqrt(halfWidth * halfWidth + halfHeight * halfHeight);

    const explosionProgress = beatActive ? 1 : Math.max(0, 1 - (time % EXPLOSION_DURATION) / EXPLOSION_DURATION);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let row = 0; row < gridRows; row++) {
      for (let col = 0; col < gridCols; col++) {
        const centerX = col * cellWidth + cellWidth / 2;
        const centerY = row * cellHeight + cellHeight / 2;

        const dx = centerX - halfWidth;
        const dy = centerY - halfHeight;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const distNorm = dist / maxDist;

        const cellExplosion = explosionProgress * (1 - distNorm) * beatLevel;
        // Near-zero cells fill/stroke fully transparent, zero-length shapes anyway — skip the
        // (shadowBlur-heavy) draw calls entirely rather than paying for invisible work every frame.
        if (cellExplosion < MIN_VISIBLE_EXPLOSION) continue;

        const seed = (col + 1) * 1000 + (row + 1) * 37;

        ctx.save();
        ctx.translate(centerX, centerY);

        for (let s = 0; s < shardsPerCell; s++) {
          const angleBase = (s / shardsPerCell) * 2 * Math.PI;
          const angleVariation = (pseudoRand(seed, s * 3) - 0.5) * 0.6;
          const angle = angleBase + angleVariation + time * 8 * (0.5 + pseudoRand(seed, s * 7));

          const shardLength = cellWidth * 0.3 * (0.7 + pseudoRand(seed, s * 5));
          const explosionLength = shardLength * cellExplosion * (0.5 + pseudoRand(seed, s * 11));
          const lineWidth = 1.2 + 2.5 * cellExplosion * pseudoRand(seed, s * 13);
          const baseRadius = cellWidth * 0.15 * pseudoRand(seed, s * 17);

          const baseX = Math.cos(angle) * baseRadius;
          const baseY = Math.sin(angle) * baseRadius;
          const tipX = baseX + Math.cos(angle) * explosionLength;
          const tipY = baseY + Math.sin(angle) * explosionLength;

          const shardColor = color(Math.floor(s * 3 + time * 8));

          ctx.strokeStyle = shardColor;
          ctx.lineWidth = lineWidth;
          ctx.shadowColor = shardColor;
          ctx.shadowBlur = 6 * cellExplosion;

          ctx.beginPath();
          ctx.moveTo(baseX, baseY);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
        }

        const glowRadiusBase = Math.min(cellWidth, cellHeight) * 0.15;
        const glowRadius = glowRadiusBase * (1 + 1.8 * cellExplosion);
        const glowAlpha = 0.5 * cellExplosion;
        const glowColor = color(row + col);

        ctx.beginPath();
        ctx.fillStyle = glowColor;
        ctx.globalAlpha = glowAlpha;
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 12 * cellExplosion;
        ctx.arc(0, 0, glowRadius, 0, 2 * Math.PI);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
        ctx.restore();
      }
    }
  }
}

export const gridShardsEffectDefinition = {
  ctor: GridShardsEffect,
  icon: '⟐',
  label: { en: 'Grid Shards', ru: 'Осколки сетки' },
  category: 'beat',
  fullscreen: true,
  stateful: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.0, speed: 1.0 },
} satisfies EffectDefinition;
