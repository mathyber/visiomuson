import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { applyMotionOnlyTransform, type LayerWithSpinAndTransform } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`
 * transformed by spin + swing + sway + panZoom only — manual transform is `TransformProcessor`,
 * a separate reorderable step (Transform/Motion split). Splitting them means they now compose
 * sequentially instead of as one combined matrix: when both a nonzero manual offset AND active
 * spin/swing/panZoom-scale are present, the result differs from the old fused behavior (the
 * offset ends up rotated/scaled by whichever motion is active) — a disclosed, accepted trade-off
 * for true reorderability, see `applyLayerTransform`'s doc comment in `renderUtils.ts`.
 */
export class LayerMotionProcessor extends ProcessorModule {
  readonly name = 'layerMotion';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const layer = (params?.layer as LayerWithSpinAndTransform | undefined) ?? {};
    output.save();
    applyMotionOnlyTransform(output, layer, width, height, timeSec);
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
