import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export type SpectrumParams = Record<string, unknown>;

export abstract class BaseSpectrumRenderer {
  abstract readonly name: string;
  abstract draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: SpectrumParams): void;
}
