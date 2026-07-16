import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { computePulseScale } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/** Raw buffer-pixel pivot point — when passed, Pulse scales around this point instead of the
 * buffer's center. The caller is responsible for computing it in the buffer's *current* coordinate
 * frame at the point Pulse actually runs (see the engines' pivot-tracking comment where this is
 * built), since a preceding `transform`/`layerMotion` step moves that frame around. */
export interface PulsePivot {
  x: number;
  y: number;
}

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`
 * scaled around a pivot point. Replaces the old three copy-pasted center-scale-center
 * ctx-transform blocks (generic pulse, `needsPulseCrop`, `pulseAfterWarp`) — those interaction
 * rules are now just "what's ordered before Pulse in `Layer.processors[]`" instead of special
 * cases: `Warp` then `Pulse` reproduces `pulseAfterWarp` (pivot stays the buffer center — Warp
 * isn't pivot-tracked, see the engines' comment). `Crop`(+`Transform`)+`Pulse` reproduces
 * `needsPulseCrop`, generalized: the caller tracks where the crop rect's center ends up after any
 * `transform`/`layerMotion` step that ran before Pulse and passes that as `params.pivot`, so pulsing
 * centers on the *currently visible* cropped region, not its pre-transform position or the raw
 * buffer center.
 *
 * Whether this step runs at all is purely a chain-level decision (`Layer.processors[]`'s bypass,
 * see `ModuleChainList.tsx`'s eye icon) — there is deliberately no separate "enabled" concept in
 * here anymore. `Layer.pulse` (the old standalone on/off field) is read only by
 * `resolveProcessorChain.ts`'s auto/default-order fallback, for layers that have never had their
 * chain explicitly touched; it's not consulted here, so it can't silently disagree with the chain.
 */
export class PulseProcessor extends ProcessorModule {
  readonly name = 'pulse';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    _timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? params.intensity : 0.3;
    const scale = computePulseScale(data, intensity);
    if (scale === 1) {
      output.drawImage(input, 0, 0);
      return;
    }
    const pivot = params?.pivot as PulsePivot | undefined;
    const pivotX = pivot?.x ?? width / 2;
    const pivotY = pivot?.y ?? height / 2;
    output.save();
    output.translate(pivotX, pivotY);
    output.scale(scale, scale);
    output.translate(-pivotX, -pivotY);
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
