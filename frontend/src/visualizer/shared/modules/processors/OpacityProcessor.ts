import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-in/buffer-out alpha scaler. Layer-only in the fixed-scope sense (still selectable at
 * project scope through the generic "Прочее…" picker, see `LAYER_PROCESSOR_TYPES`'s doc comment) —
 * originally never offered in the project-level chain since a project has no per-layer buffer to
 * fade. Unlike `blendMode` (which needs the shared working canvas other layers already sit on, and
 * stays a true layer-level field outside this chain entirely — see `ColorGradeProcessor.ts`'s doc
 * comment), opacity only
 * scales this layer's own isolated buffer, so it's a normal reorderable/bypassable step like the
 * rest.
 */
export class OpacityProcessor extends ProcessorModule {
  readonly name = 'opacity';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const opacity = typeof params?.opacity === 'number' ? params.opacity : 1;
    output.save();
    output.globalAlpha = Math.max(0, Math.min(1, opacity));
    // Explicit width/height (not `input`'s own natural size): every chain buffer is already
    // `width`×`height`, so this was a no-op distinction there — but this processor's `process()`
    // also runs against an arbitrarily-sized `input` now (the "Прочее…" picker's live preview,
    // `AddProcessorLibraryModal.tsx`'s `BuiltinPreviewRenderer`, feeds it a raw demo photo), where
    // omitting the destination size drew the source at its own native pixel size instead of scaled
    // to fit — cropped to just its top-left corner in a smaller preview canvas.
    output.drawImage(input, 0, 0, width, height);
    output.restore();
  }
}
