import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

export class TestEffect extends BaseEffect {
  readonly name = 'Test Effect';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, _palette: string[], params: EffectParams = {}): void {
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    ctx.fillStyle = crossingActive ? '#ff0000' : '#000000';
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
