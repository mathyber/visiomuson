import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class TestEffect extends BaseEffect {
  readonly name = 'Test Effect';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, _palette: string[]): void {
    ctx.fillStyle = data.crossingActive ? '#ff0000' : '#000000';
    ctx.fillRect(0, 0, width, height);
  }
}

export const testEffectDefinition = {
  ctor: TestEffect,
  icon: '🧪',
  label: { en: 'Test Effect', ru: 'Тест-эффект' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  adminOnly: true,
} satisfies EffectDefinition;
