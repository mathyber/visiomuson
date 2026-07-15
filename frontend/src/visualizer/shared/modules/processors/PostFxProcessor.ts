import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { buildLayerPostFxFilter, type LayerPostFxData } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Thin wrapper around `buildLayerPostFxFilter` (`../../renderUtils.ts`) plus the filter+opacity+
 * blendMode compositing block that already exists in both render paths. `input` is expected to be
 * the offscreen canvas the layer was rendered into while postFx-active (today's `postFxCanvas`).
 * Opacity/blendMode are folded into this step (not applied earlier) because today's orchestration
 * defers them here specifically when postFx is active — preserved as-is, not redesigned.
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
    if (!filter) return;
    const opacity = typeof params?.opacity === 'number' ? Math.max(0, Math.min(1, params.opacity)) : 1;
    const blendMode = (params?.blendMode as string | undefined) ?? 'source-over';

    output.save();
    output.globalAlpha = opacity;
    output.globalCompositeOperation = blendMode;
    output.filter = filter;
    output.drawImage(input, 0, 0);
    output.filter = 'none';
    output.restore();
  }
}
