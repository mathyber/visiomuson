import type { SKRSContext2D } from '@napi-rs/canvas';
import type { AudioData } from '../analyzer.js';

export type Ctx2D = SKRSContext2D;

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
