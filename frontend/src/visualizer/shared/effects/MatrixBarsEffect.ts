import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';
import { toRgba } from '../renderUtils.js';

const GRID_COLS = 32;
const GRID_ROWS = 16;

/** Wraps around the palette instead of falling straight to a hardcoded color, so a 1-color
 * palette (or any palette shorter than the slot index) reuses the colors it does have instead
 * of mixing in an unrelated hardcoded default. */
function pickPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  return palette[index % palette.length] ?? fallback;
}

export class MatrixBarsEffect extends BaseEffect {
  readonly name = 'Matrix Bars';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], _params: EffectParams = {}): void {
    const bands = data.octaveBands;
    const bandCount = bands.length;
    const cellW = width / GRID_COLS;
    const cellH = height / GRID_ROWS;
    const resScale = Math.min(width, height) / 1080;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    // Bar outlines use palette[1] (unchanged). Glow/highlight follows the palette too, but from
    // a different slot (palette[2], the fill gradient's bright end) so it reads as its own color
    // instead of blending into the outline. All three wrap around the palette (pickPaletteColor)
    // rather than falling to a hardcoded default, so a 1-color palette uses that one color
    // everywhere instead of mixing in unrelated green/dark-green fallbacks.
    const fillColor = pickPaletteColor(palette, 0, '#030');
    const outlineColor = pickPaletteColor(palette, 1, '#0f0');
    const glowColor = pickPaletteColor(palette, 2, '#0f0');

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.strokeStyle = outlineColor;
    ctx.fillStyle = fillColor;
    ctx.lineWidth = 0.5 * resScale;
    ctx.shadowColor = toRgba(glowColor, 0.6);
    ctx.shadowBlur = 8 * resScale;

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const x = c * cellW;
        const y = r * cellH;
        const bandIndex = Math.floor(((r + c) / (GRID_ROWS + GRID_COLS)) * bandCount);
        const amplitude = bands[bandIndex] || 0;
        const level = Math.min(1, amplitude * 8);
        const barHeight = level * cellH * 0.9;
        const baseY = y + cellH * 0.95;

        ctx.beginPath();
        ctx.moveTo(x + cellW * 0.1, baseY);
        ctx.lineTo(x + cellW * 0.1, baseY - barHeight);
        ctx.lineTo(x + cellW * 0.9, baseY - barHeight);
        ctx.lineTo(x + cellW * 0.9, baseY);
        ctx.closePath();

        const grad = ctx.createLinearGradient(x, baseY - barHeight, x, baseY);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, fillColor);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.stroke();

        const pulse = Math.sin(time * 8 + (r + c) * 0.3) * 0.5 + 0.5;
        if (pulse > 0.7 && level > 0.1) {
          ctx.beginPath();
          ctx.strokeStyle = toRgba(glowColor, pulse);
          ctx.lineWidth = (1 + pulse * 2) * resScale;
          ctx.moveTo(x + cellW * 0.1, baseY - barHeight);
          ctx.lineTo(x + cellW * 0.9, baseY - barHeight);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }
}

export const matrixBarsEffectDefinition = {
  ctor: MatrixBarsEffect,
  icon: '▥',
  label: { en: 'Matrix Bars', ru: 'Матричные бары' },
  category: 'geometry',
  fullscreen: true,
  usesSpectrum: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.2, speed: 1.0 },
} satisfies EffectDefinition;
