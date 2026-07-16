import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { drawWarpedCanvas, type LayerWarpData } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `drawWarpedCanvas` (`../../renderUtils.ts`) — no math duplicated, just
 * gives the existing warp compositing a `ProcessorModule` shape. `input` is expected to be the
 * offscreen canvas the layer was rendered into while warp-active (today's `warpCanvas` in
 * `VisualizerEngine.ts`/`OfflineRenderWorker.ts`); this class doesn't own or create that canvas.
 */
export class WarpProcessor extends ProcessorModule {
  readonly name = 'warp';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const warp = (params?.warp as LayerWarpData | null | undefined) ?? null;
    drawWarpedCanvas(output, input, warp, width, height);
  }
}
