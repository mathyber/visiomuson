import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class TestEffect extends BaseEffect {
  readonly name = 'Test Effect';

  draw(ctx: Ctx2D, _data: AudioData, width: number, height: number, _palette: string[]): void {
    ctx.fillStyle = '#aa00ff';
    ctx.fillRect(0, 0, width, height);
  }
}
