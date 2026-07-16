import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { buildLayerPostFxFilter, type LayerPostFxData } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `buildLayerPostFxFilter` (`../../renderUtils.ts`). Draws `input` into
 * `output` with the CSS-style blur/brightness filter applied — always draws (even with no filter),
 * unlike the pre-phase-6 version, since it's now one interchangeable step in `Layer.processors[]`
 * rather than a special always-last stage. Opacity/blendMode moved out to the single "composite
 * the finished chain onto the working canvas" step every layer goes through (phase 6) — no longer
 * this processor's job specifically.
 */
export class PostFxProcessor extends ProcessorModule {
  readonly name = 'postFx';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    _width: number,
    _height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const postFx = (params?.postFx as LayerPostFxData['postFx'] | undefined) ?? undefined;
    const filter = buildLayerPostFxFilter({ postFx });
    output.save();
    if (filter) output.filter = filter;
    output.drawImage(input, 0, 0);
    output.filter = 'none';
    output.restore();
  }
}
