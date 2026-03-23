import type { AudioData } from '../audio/types.js';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export abstract class BaseEffect {
  abstract readonly name: string;

  abstract draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void;
}
