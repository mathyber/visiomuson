import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { applyLayerTransform, type LayerWithSpinAndTransform } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`
 * transformed by manual transform + spin + swing + sway + panZoom, bundled as ONE module rather
 * than five independently-orderable ones — they're additive in `applyLayerTransform` (order
 * doesn't matter among themselves); decomposing them would make their combination sequential
 * instead, a real behavior change with no requested benefit. `LayerWithSpinAndTransform` is
 * already exactly the flat-scalar shape this module's `params` holds.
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
    applyLayerTransform(output, layer, width, height, timeSec);
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
