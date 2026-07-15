import { TransformProcessorModule, type ResolvedModuleParams } from '../types.js';
import { applyLayerTransform, type LayerWithSpinAndTransform } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `applyLayerTransform` (`../../renderUtils.ts`) — bundles manual transform +
 * spin + swing + sway + panZoom as ONE module, not four independently-orderable ones. They're
 * additive in `applyLayerTransform` today (order-independent); decomposing them into separate
 * reorderable processors would make composition sequential instead (order would start to matter,
 * a real behavior change) — deliberately out of scope for this migration, see the plan's
 * "important nuance" note. `LayerWithSpinAndTransform` is already exactly the flat-scalar shape a
 * future `ModuleInstance.params` for this module would hold.
 */
export class LayerMotionProcessor extends TransformProcessorModule {
  readonly name = 'layerMotion';

  apply(
    ctx: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const layer = (params?.layer as LayerWithSpinAndTransform | undefined) ?? {};
    applyLayerTransform(ctx, layer, width, height, timeSec);
  }
}
