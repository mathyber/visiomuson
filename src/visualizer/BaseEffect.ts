import type { AudioData } from '../audio/types.js';

export abstract class BaseEffect {
  abstract readonly name: string;

  abstract draw(
    ctx: CanvasRenderingContext2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void;
}
