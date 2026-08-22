import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

/** Deterministic GLSL-style hash — no need for a real PRNG, just a cheap repeatable "random-looking"
 * value per (seed, index) pair so tear bands stay stable within one animation frame. */
function pseudoRandom(a: number, b: number): number {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Built-in ("Встроенные") plugin processor — horizontal band-tear + a two-tone color-fringe pass.
 * Genuinely stateful (unlike the other two built-ins): caches a small offscreen tint canvas per
 * instance so the fringe pass doesn't allocate one every frame — see `builtinRegistry.ts`'s doc
 * comment on why every plugin instance gets its own dedicated cached instance regardless.
 *
 * Pixel constants here (band count, fringe shift) are deliberately computed relative to the real
 * `width`/`height` passed in, not hardcoded — a processor's `process()` receives real buffer
 * pixels, not the resScale-normalized "logical 1080p" dimensions a generator's `draw()` gets (see
 * CLAUDE.md's pixel-constants note, which explicitly does NOT cover processors).
 */
export class GlitchProcessor extends ProcessorModule {
  readonly name = 'glitch';

  private tintCanvas: OffscreenCanvas | null = null;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? Math.max(0, Math.min(1, params.intensity)) : 0.5;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    // Horizontal tear: a handful of bands re-drawn from the same source row but shifted
    // horizontally — a subset "tears" each ~1/12s tick, driven by a cheap deterministic hash
    // rather than a real RNG (stays stable within one tick, changes on the next).
    const bandCount = 8;
    const bandH = height / bandCount;
    const seed = Math.floor(timeSec * 12);
    for (let i = 0; i < bandCount; i++) {
      const r = pseudoRandom(seed, i);
      if (r <= 0.7) continue;
      const dx = (r - 0.85) * width * intensity * 0.4;
      const y = i * bandH;
      output.drawImage(input, 0, y, width, bandH, dx, y, width, bandH);
    }

    // Color fringe: two tinted, oppositely-shifted copies of the whole frame, screened on top —
    // an approximation of chromatic aberration (not per-channel-accurate, Canvas2D has no cheap
    // way to isolate a single color channel), built via one small reused offscreen canvas rather
    // than getImageData/putImageData (too slow to run every frame).
    if (!this.tintCanvas || this.tintCanvas.width !== width || this.tintCanvas.height !== height) {
      this.tintCanvas = new OffscreenCanvas(width, height);
    }
    const tctx = this.tintCanvas.getContext('2d')!;
    const shift = 4 * intensity;

    output.save();
    output.globalCompositeOperation = 'screen';
    output.globalAlpha = intensity;

    tctx.clearRect(0, 0, width, height);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, shift, 0, width, height);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(255,0,60,0.5)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);

    tctx.clearRect(0, 0, width, height);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, -shift, 0, width, height);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(0,200,255,0.5)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);

    output.restore();
  }

  dispose(): void {
    this.tintCanvas = null;
  }
}
