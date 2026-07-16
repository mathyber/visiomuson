import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`,
 * clipped to a fractional-edge rect — same size buffer as everything else in the chain, area
 * outside the rect left transparent (not a smaller buffer). This is what makes `Crop` then `Pulse`
 * reproduce the old `needsPulseCrop` fused behavior for free, with no special case: scaling a
 * same-size mostly-transparent buffer around canvas center moves the visible (opaque) region
 * exactly like scaling a smaller pre-cropped buffer around that same external pivot would.
 */
export class CropProcessor extends ProcessorModule {
  readonly name = 'crop';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const left = typeof params?.left === 'number' ? params.left : 0;
    const right = typeof params?.right === 'number' ? params.right : 0;
    const top = typeof params?.top === 'number' ? params.top : 0;
    const bottom = typeof params?.bottom === 'number' ? params.bottom : 0;
    if (left <= 0 && right <= 0 && top <= 0 && bottom <= 0) {
      output.drawImage(input, 0, 0);
      return;
    }
    output.save();
    output.beginPath();
    output.rect(left * width, top * height, (1 - left - right) * width, (1 - top - bottom) * height);
    output.clip();
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
