import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { applyManualLayerTransform, type LayerWithSpinAndTransform } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`
 * transformed by the layer's manual transform (offset/scale/rotation/mirror) only — spin/swing/
 * sway/panZoom is `LayerMotionProcessor`, a separate reorderable step (Transform/Motion split,
 * see its doc comment for the accepted composition trade-off).
 */
export class TransformProcessor extends ProcessorModule {
  readonly name = 'transform';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const layer = (params?.layer as Pick<LayerWithSpinAndTransform, 'transform'> | undefined) ?? {};
    output.save();
    applyManualLayerTransform(output, layer, width, height);
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
