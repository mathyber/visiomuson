import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { type EffectDefinition } from './registry.js';

export class HeartPulseEffect extends BaseEffect {
  readonly name = 'Heart Pulse';

  private drawPreciseHeart(c: Ctx2D, x: number, y: number, size: number): void {
    const hw = size * 1.0; 
    const hh = size * 1.2;
    const notchY = y - hh * 0.2;
    const tipY = y + hh * 1.1;

    c.beginPath();
    c.moveTo(x, notchY);

    c.bezierCurveTo(
      x - hw * 0.3, y - hh * 0.55, 
      x - hw * 1.0, y - hh * 0.45, 
      x - hw * 1.0, y + hh * 0.1
    );

    c.bezierCurveTo(
      x - hw * 1.0, y + hh * 0.5, 
      x - hw * 0.5, y + hh * 0.85, 
      x, tipY
    );

    c.bezierCurveTo(
      x + hw * 0.5, y + hh * 0.85, 
      x + hw * 1.0, y + hh * 0.5, 
      x + hw * 1.0, y + hh * 0.1
    );

    c.bezierCurveTo(
      x + hw * 1.0, y - hh * 0.45, 
      x + hw * 0.3, y - hh * 0.55, 
      x, notchY
    );

    c.closePath();
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {}
  ): void {
    const weight = typeof params.lineWidth === 'number' ? params.lineWidth : 6;
    const dashWeight = typeof params.dashWidth === 'number' ? params.dashWidth : 2;
    const glowStr = typeof params.glowIntensity === 'number' ? params.glowIntensity : 1.0;
    
    // --- Усиленная формула пульсации ---
    // 1. Возводим subBass в степень 1.5, чтобы выделить только сильные удары (кик)
    // 2. Умножаем на 180 (было 115) для большего размаха
    // 3. Добавляем немного влияния общей энергии (energySmoothed), чтобы сердце не замирало совсем
    const baseSize = Math.min(width, height) * 0.15;
    const beat = Math.pow(data.subBass, 1.5) * 180;
    const wobble = data.energySmoothed * 40;
    const size = Math.max(100, data.spectralFlux * baseSize + beat + wobble);
    
    const cx = width / 2;
    const cy = height / 2 - size * 0.3;
    const mainColor = palette[0];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // --- 1. Свечение (Glow) ---
    if (glowStr > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = mainColor;
      
      // Свечение теперь тоже сильно зависит от удара
      const currentGlow = (10 + beat * 0.5 + data.energy * 20) * glowStr;
      
      ctx.shadowBlur = currentGlow;
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = weight;
      this.drawPreciseHeart(ctx, cx, cy, size);
      ctx.stroke();
      
      // Дополнительный слой для "ядерного" эффекта в центре
      ctx.shadowBlur = currentGlow * 0.3;
      ctx.stroke();
      ctx.restore();
    }

    // --- 2. Основной контур ---
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = weight;
    this.drawPreciseHeart(ctx, cx, cy, size);
    ctx.stroke();

    // --- 3. Внешний рандомный пунктир ---
    if (data.spectralFlux > 0.08 && !!dashWeight) {
      // Пунктир отлетает дальше при сильном ударе
      const gap = 15 + data.spectralFlux * 60 + beat * 0.2;
      
      ctx.lineWidth = dashWeight;
      ctx.setLineDash([100, 150, 50, 250, 120]); // Огромные пропуски
      ctx.lineDashOffset = data.energySmoothed * 400;
      
      if (glowStr > 0) {
        ctx.shadowBlur = 15 * glowStr;
        ctx.shadowColor = mainColor;
      }

      this.drawPreciseHeart(ctx, cx, cy, size + gap);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

export const heartPulseDefinition = {
  ctor: HeartPulseEffect,
  icon: '💓',
  label: { en: 'Heart Pulse', ru: 'Пульс сердца' },
  audioBias: { bassBoost: 1.8, trebleBoost: 0.3, speed: 1.0 }, // Усилили бас в реестре
  params: {
    lineWidth: { 
      type: 'number', 
      label: { en: 'Line Width', ru: 'Толщина сердца' }, 
      default: 6, min: 1, max: 100, step: 1 
    },
    dashWidth: { 
      type: 'number', 
      label: { en: 'Dash Width', ru: 'Толщина пунктира' }, 
      default: 2, min: 0, max: 100, step: 1 
    },
    glowIntensity: { 
      type: 'number', 
      label: { en: 'Glow Strength', ru: 'Сила свечения' }, 
      default: 1.0, min: 0, max: 10, step: 0.1 
    },
  },
} satisfies EffectDefinition;