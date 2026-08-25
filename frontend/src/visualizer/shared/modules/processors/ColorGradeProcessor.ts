import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { buildLayerPostFxFilter, type LayerPostFxData } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-in/buffer-out CSS-style color grade (brightness/contrast/saturation/hue-rotate/grayscale/
 * sepia/invert) — the non-blur half of the old combined `PostFxProcessor` (split so blur and color
 * grade become independently reorderable/bypassable steps, see `LAYER_PROCESSOR_TYPES`'s doc
 * comment in `../types.ts`). `BlurProcessor` is the dedicated blur half. Reuses
 * `buildLayerPostFxFilter` as-is — passing no `blurPx` key just keeps that part of the built
 * filter string empty, so a stray `blurPx` in `params` (shouldn't happen — `BUILTIN_PROCESSOR_REGISTRY`'s
 * `colorGrade` schema doesn't declare it) would be silently ignored rather than double-applying it.
 *
 * `blendMode` is a true layer-level field, not a plugin/processor of any kind — it needs the shared
 * working canvas other layers already sit on (applied once at the single "composite the finished
 * chain onto the working canvas" step every layer goes through), which a buffer-in/buffer-out
 * chain step like this one can't see.
 */
export class ColorGradeProcessor extends ProcessorModule {
  readonly name = 'colorGrade';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const postFx = params as unknown as LayerPostFxData['postFx'] | undefined;
    const filter = buildLayerPostFxFilter({ postFx });
    if (!filter) {
      output.drawImage(input, 0, 0, width, height);
      return;
    }
    output.save();
    output.filter = filter;
    output.drawImage(input, 0, 0, width, height);
    output.filter = 'none';
    output.restore();
  }
}
