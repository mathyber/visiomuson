import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/**
 * Built-in ("Встроенные") plugin processor — radial mirror symmetry. Repeatedly redraws the whole
 * input, rotated by one wedge-angle step at a time and clipped to that wedge, with every other
 * wedge mirrored (`scale(1,-1)`) so adjacent slices line up into a seamless kaleidoscope instead of
 * a simple pinwheel of repeats. Entirely composed from `Ctx2D`'s existing save/translate/rotate/
 * clip/drawImage primitives — no separate offscreen canvas needed, unlike the processors that need
 * pixel access. `segments` sets how many wedges make up the full circle; `spinSpeed` slowly rotates
 * which slice of the source image feeds the pattern, in degrees per second (0 holds it still,
 * negative reverses direction).
 *
 * No background fill needed before the wedge loop: `radius` is the exact center-to-corner
 * distance, so the full-circle union of the `segments` wedges always covers the entire canvas
 * rectangle (corners sit exactly on the circle) — every pixel gets painted by exactly one wedge's
 * `drawImage`, alpha included, so a layer that was transparent going in stays transparent wherever
 * the source was.
 */
export class KaleidoscopeProcessor extends ProcessorModule {
  readonly name = 'kaleidoscope';

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const segments = Math.max(2, Math.min(24, Math.round(typeof params?.segments === 'number' ? params.segments : 6)));
    const spinSpeedDeg = typeof params?.spinSpeed === 'number' ? params.spinSpeed : 6;
    const wedgeAngle = (Math.PI * 2) / segments;
    const cx = width / 2, cy = height / 2;
    const radius = Math.hypot(cx, cy);
    const spinRad = (spinSpeedDeg * Math.PI) / 180 * timeSec;

    output.save();

    for (let i = 0; i < segments; i++) {
      output.save();
      output.translate(cx, cy);
      output.rotate(wedgeAngle * i + spinRad);
      if (i % 2 === 1) output.scale(1, -1);
      output.beginPath();
      output.moveTo(0, 0);
      output.arc(0, 0, radius, -wedgeAngle / 2, wedgeAngle / 2);
      output.closePath();
      output.clip();
      output.drawImage(input, -cx, -cy, width, height);
      output.restore();
    }
    output.restore();
  }
}
