import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const GRID_COLS = 40;
const GRID_ROWS = 25;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16) || 0,
    g: parseInt(hex.slice(3, 5), 16) || 0,
    b: parseInt(hex.slice(5, 7), 16) || 0,
  };
}

export class HexSpectrumEffect extends BaseEffect {
  readonly name = 'Hex Spectrum';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], _params: EffectParams = {}): void {
    const cellWidth = width / GRID_COLS;
    const cellHeight = height / GRID_ROWS;
    const resScale = Math.min(width, height) / 1080;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    const octaveBands = data.octaveBands;
    const paletteLength = Math.max(1, palette.length);
    // Every cell's base color only depends on (col+row) % paletteLength, so decode each
    // palette color's hex -> rgb once per frame instead of re-parsing the same handful of
    // strings up to 1000 times (one per grid cell).
    const paletteRgb = Array.from({ length: paletteLength }, (_, idx) => hexToRgb(palette[idx] ?? '#ffffff'));

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let row = 0; row < GRID_ROWS; row++) {
      // bandIndex/bandVal only depend on `row`, not `col` — hoisted out of the column loop (the
      // original recomputed the identical value 40 times per row).
      const bandIndex = Math.floor((row / GRID_ROWS) * 30);
      const bandVal = octaveBands ? (octaveBands[bandIndex] || 0) : 0;

      const size = cellHeight * 0.8 * (0.5 + bandVal);
      const lineWidth = (1 + bandVal * 2) * resScale;
      const fillAlpha = 0.3 + 0.7 * bandVal;

      for (let col = 0; col < GRID_COLS; col++) {
        const x = col * cellWidth + cellWidth / 2;
        const y = row * cellHeight + cellHeight / 2;

        // bandVal/pulse are weighted so their sum never exceeds 1 (0.7 + 0.3), instead of the
        // original ×3-before-clamp that pinned intensity at 1 the moment bandVal crossed ~0.33 —
        // most cells during any active music. bandVal still dominates (cells brighten with their
        // band), pulse now only adds a mild ambient shimmer instead of pushing straight into the
        // ceiling.
        const pulse = Math.sin(time * 4 + (col + row) * 0.3) * 0.5 + 0.5;
        const intensity = clamp(bandVal * 0.7 + pulse * 0.3, 0, 1);

        const { r, g, b } = paletteRgb[(col + row) % paletteLength];
        const fillColor = `rgb(${Math.floor(r * intensity)}, ${Math.floor(g * intensity)}, ${Math.floor(b * intensity)})`;

        ctx.save();
        ctx.translate(x, y);

        const angle = time * 2 + (col * row) * 0.1;
        ctx.rotate(angle);

        ctx.strokeStyle = fillColor;
        ctx.lineWidth = lineWidth;

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angleSegment = ((Math.PI * 2) / 6) * i;
          const radius = size * (0.5 + 0.5 * Math.sin(time * 5 + i * 3));
          const px = Math.cos(angleSegment) * radius;
          const py = Math.sin(angleSegment) * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angleSegment = ((Math.PI * 2) / 6) * i + Math.PI / 6;
          const radius = size * (0.3 + 0.3 * Math.cos(time * 7 + i * 4));
          const px = Math.cos(angleSegment) * radius;
          const py = Math.sin(angleSegment) * radius;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = fillColor;
        ctx.globalAlpha = fillAlpha;
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.restore();
      }
    }
  }
}

export const hexSpectrumEffectDefinition = {
  ctor: HexSpectrumEffect,
  icon: '⬡',
  label: { en: 'Hex Spectrum', ru: 'Гекс-спектр' },
  category: 'geometry',
  fullscreen: true,
  usesSpectrum: true,
  audioBias: { bassBoost: 1.1, trebleBoost: 1.1, speed: 1.0 },
} satisfies EffectDefinition;
