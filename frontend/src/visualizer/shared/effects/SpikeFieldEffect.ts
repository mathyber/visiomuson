import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const GRID_COLS = 24;
const GRID_ROWS = 14;

export class SpikeFieldEffect extends BaseEffect {
  readonly name = 'Spike Field';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], _params: EffectParams = {}): void {
    const cellW = width / GRID_COLS;
    const cellH = height / GRID_ROWS;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    const bass = data.bass || 0;
    const mid = data.mid || 0;
    const treble = data.treble || 0;
    const energy = data.energy || 0;
    const presence = data.presence || 0;
    const air = data.air || 0;

    const baseRadius = Math.min(cellW, cellH) * 0.35;
    const resScale = Math.min(width, height) / 1080;
    const paletteLength = Math.max(1, palette.length);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const x = col * cellW + cellW / 2;
        const y = row * cellH + cellH / 2;
        const index = row * GRID_COLS + col;
        const phase = time * 3 + index * 0.3;

        const bassMod = Math.sin(phase) * bass * 0.8 + 1;
        const midMod = Math.cos(phase * 1.5) * mid * 0.6 + 1;
        const trebleMod = Math.sin(phase * 2.5 + Math.PI / 4) * treble * 0.5 + 1;
        const radius = baseRadius * bassMod * midMod * trebleMod * (0.5 + energy * 0.5);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(phase * 2);

        const gradient = ctx.createLinearGradient(-radius, -radius, radius, radius);
        gradient.addColorStop(0, palette[index % paletteLength] ?? '#ffffff');
        gradient.addColorStop(0.5, palette[(index + 3) % paletteLength] ?? '#ffffff');
        gradient.addColorStop(1, palette[(index + 6) % paletteLength] ?? '#ffffff');
        ctx.strokeStyle = gradient;
        ctx.lineWidth = (1.5 + presence * 3) * resScale;
        ctx.shadowColor = palette[(index + 1) % paletteLength] ?? '#ffffff';
        ctx.shadowBlur = (5 + air * 15) * resScale;

        ctx.beginPath();
        const spikes = 8 + Math.floor(energy * 6);
        for (let i = 0; i < spikes; i++) {
          const angle = (i / spikes) * 2 * Math.PI;
          const innerRadius = radius * (0.4 + 0.3 * Math.sin(time * 5 + i));
          const outerRadius = radius;
          const ix = Math.cos(angle) * innerRadius;
          const iy = Math.sin(angle) * innerRadius;
          const ox = Math.cos(angle) * outerRadius;
          const oy = Math.sin(angle) * outerRadius;
          if (i === 0) ctx.moveTo(ix, iy);
          else ctx.lineTo(ix, iy);
          ctx.lineTo(ox, oy);
        }
        ctx.closePath();
        ctx.stroke();

        ctx.restore();
      }
    }
  }
}

export const spikeFieldEffectDefinition = {
  ctor: SpikeFieldEffect,
  icon: '✱',
  label: { en: 'Spike Field', ru: 'Поле шипов' },
  category: 'geometry',
  fullscreen: true,
  audioBias: { bassBoost: 1.2, trebleBoost: 1.1, speed: 1.0 },
} satisfies EffectDefinition;
