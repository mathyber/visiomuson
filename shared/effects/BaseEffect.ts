import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export abstract class BaseEffect {
  abstract readonly name: string;
  abstract draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void;
}
