import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class TestEffect extends BaseEffect {
  readonly name = 'Test Effect';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, _palette: string[]): void {
    ctx.fillStyle = data.isBeat ? '#ff0000' : '#000000';
    ctx.fillRect(0, 0, width, height);
  }
}

export const testEffectDefinition = {
  ctor: TestEffect,
  icon: '\u{1F9EA}',
  label: { en: 'Test Effect', ru: '\u0422\u0435\u0441\u0442-\u044d\u0444\u0444\u0435\u043a\u0442' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  adminOnly: true,
} satisfies EffectDefinition;
