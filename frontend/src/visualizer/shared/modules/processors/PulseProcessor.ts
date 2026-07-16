import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import { computePulseScale } from '../../renderUtils.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Buffer-based (see `ProcessorModule`'s own doc comment for why): draws `input` into `output`
 * scaled around the canvas center. Replaces the old three copy-pasted center-scale-center
 * ctx-transform blocks (generic pulse, `needsPulseCrop`, `pulseAfterWarp`) — those interaction
 * rules are now just "what's ordered before Pulse in `Layer.processors[]`" instead of special
 * cases: `Crop` then `Pulse` reproduces `needsPulseCrop` (scales the already-cropped buffer around
 * canvas center — same pixels as scaling a smaller pre-cropped buffer around that same external
 * pivot), `Warp` then `Pulse` reproduces `pulseAfterWarp`.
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
    const enabled = params?.enabled !== false;
    const scale = computePulseScale(data, intensity, enabled);
    if (scale === 1) {
      output.drawImage(input, 0, 0);
      return;
    }
    output.save();
    output.translate(width / 2, height / 2);
    output.scale(scale, scale);
    output.translate(-width / 2, -height / 2);
    output.drawImage(input, 0, 0);
    output.restore();
  }
}
