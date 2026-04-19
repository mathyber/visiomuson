import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioAnalysisSourceFrame, AudioAnalysisSourceName, AudioData } from '../audioData.js';
import { getRealtimeSourceFrame } from '../audioTimelineAdapter.js';

const SOURCES: AudioAnalysisSourceName[] = ['realtime', 'meyda', 'essentia'];
const COLORS = ['#7cf29a', '#ffd451', '#59b9ff'];

export class KickSourceMonitorEffect extends BaseEffect {
  readonly name = 'Kick Source Monitor';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    _palette: string[],
  ): void {
    const minDim = Math.min(width, height);
    const panelX = width * 0.06;
    const panelY = height * 0.08;
    const rowGap = minDim * 0.11;
    const squareSize = minDim * 0.045;
    const textX = panelX + squareSize + minDim * 0.025;
    const titleSize = Math.max(16, Math.round(minDim * 0.028));
    const valueSize = Math.max(12, Math.round(minDim * 0.02));

    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
    fillRoundedRect(ctx, panelX - 18, panelY - 18, width * 0.52, rowGap * 3 + 36, 16);

    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `600 ${titleSize}px monospace`;
    ctx.textBaseline = 'top';
    ctx.fillText('KICK SOURCES', panelX, panelY - titleSize - 6);

    SOURCES.forEach((sourceName, index) => {
      const source = getSourceFrame(data, sourceName);
      const rowY = panelY + index * rowGap;
      const flash = clamp01(source.kick * 0.7 + source.feltHitStrength * 0.95 + (source.feltHit ? 0.4 : 0));
      const alpha = 0.18 + flash * 0.82;
      const label = sourceName.toUpperCase();

      ctx.fillStyle = withAlpha(COLORS[index], alpha);
      ctx.shadowColor = withAlpha(COLORS[index], 0.9);
      ctx.shadowBlur = squareSize * (0.2 + flash * 0.85);
      ctx.fillRect(panelX, rowY, squareSize, squareSize);
      ctx.shadowBlur = 0;

      ctx.strokeStyle = withAlpha('#ffffff', 0.22);
      ctx.lineWidth = 1;
      ctx.strokeRect(panelX, rowY, squareSize, squareSize);

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = `600 ${valueSize}px monospace`;
      ctx.fillText(label, textX, rowY - 1);

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = `${valueSize - 1}px monospace`;
      ctx.fillText(
        `kick ${fmt(source.kick)}  sub ${fmt(source.subBass)}  impact ${fmt(source.feltImpact)}  hit ${fmt(source.feltHitStrength)}  flux ${fmt(source.spectralFlux)}`,
        textX,
        rowY + valueSize + 2,
      );
    });

    ctx.restore();
  }
}

function getSourceFrame(data: AudioData, sourceName: AudioAnalysisSourceName): AudioAnalysisSourceFrame {
  if (sourceName === 'realtime') return getRealtimeSourceFrame(data);
  return data.analysisSources?.[sourceName] ?? emptySourceFrame();
}

function emptySourceFrame(): AudioAnalysisSourceFrame {
  return {
    kick: 0,
    subBass: 0,
    feltImpact: 0,
    feltHitStrength: 0,
    feltHit: false,
    onsetStrength: 0,
    bass: 0,
    energy: 0,
    energySmoothed: 0,
    spectralFlux: 0,
  };
}

function fillRoundedRect(ctx: Ctx2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function withAlpha(color: string, alpha: number): string {
  const rgb = parseColor(color);
  if (!rgb) return `rgba(255,255,255,${clamp01(alpha)})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp01(alpha)})`;
}

function parseColor(color: string): { r: number; g: number; b: number } | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!hex) return null;
  return {
    r: parseInt(hex[1].slice(0, 2), 16),
    g: parseInt(hex[1].slice(2, 4), 16),
    b: parseInt(hex[1].slice(4, 6), 16),
  };
}

function fmt(value: number): string {
  return clamp01(value).toFixed(2);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export const kickSourceMonitorEffectDefinition = {
  ctor: KickSourceMonitorEffect,
  icon: '#',
  label: { en: 'Kick Source Monitor', ru: 'Монитор источников кика' },
  audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
} satisfies EffectDefinition;
