import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Cheap deterministic "random-looking" value per input — same GLSL-hash idiom as
 * `GlitchProcessor.ts`, so a given `timeSec` always reproduces the same tear/jitter layout
 * (timeline scrub, re-export, thumbnail capture all stay consistent). */
function hash(seed: number): number {
  const x = Math.sin(seed) * 43758.5453;
  return x - Math.floor(x);
}

const NOISE_CELL_TARGET = 100;

/** Noise cells sized off the aspect ratio (mirrors `GlitchEffect.ts`'s `noiseDims`) so the static
 * grain stays square instead of stretching into rectangles in portrait frames. */
function noiseDims(width: number, height: number): { w: number; h: number } {
  const aspect = width / Math.max(1, height);
  return aspect >= 1
    ? { w: NOISE_CELL_TARGET, h: Math.max(1, Math.round(NOISE_CELL_TARGET / aspect)) }
    : { w: Math.max(1, Math.round(NOISE_CELL_TARGET * aspect)), h: NOISE_CELL_TARGET };
}

/**
 * Built-in ("Встроенные") plugin processor — the classic "worn VHS tape" look: a vertical hold
 * wobble, an occasional horizontal tracking tear, a soft full-frame chromatic color bleed,
 * scanlines, a bright roll line, a flickering head-switching noise bar at the bottom of frame, and
 * faint static grain. Rebuilt from scratch — the previous version (scanlines + one faint roll line)
 * stayed unnoticeable at any Intensity because neither component ever displaced the picture itself,
 * only drew translucent lines on top of it.
 *
 * Purely a function of (timeSec, intensity), like the old version — deliberately NOT audio-reactive
 * (compare `GlitchProcessor.ts`, which is): a tape defect is a property of the *cassette*, not a
 * reaction to the music. The chromatic bleed is intentionally full-frame here, unlike Glitch's
 * fringe (confined to its tear rects) — a faint frame-wide color smear is exactly the worn-analog
 * signature this effect is going for, just kept subtle. Stateful only for two small reused offscreen
 * canvases (perf caches, not simulation state) — no persisted state means scrubbing/seeking always
 * reproduces the same frame for a given timeSec.
 */
export class VhsProcessor extends ProcessorModule {
  readonly name = 'vhs';

  private tintCanvas: OffscreenCanvas | null = null;
  private noiseCanvas: OffscreenCanvas | null = null;
  private noiseW = 0;
  private noiseH = 0;

  private regenNoise(w: number, h: number): void {
    if (!this.noiseCanvas || this.noiseW !== w || this.noiseH !== h) {
      this.noiseCanvas = new OffscreenCanvas(w, h);
      this.noiseW = w;
      this.noiseH = h;
    }
    const nctx = this.noiseCanvas.getContext('2d')!;
    const imageData = nctx.createImageData(w, h);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    nctx.putImageData(imageData, 0, 0);
  }

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    _data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void {
    const intensity = typeof params?.intensity === 'number' ? clamp01(params.intensity) : 0.5;
    output.drawImage(input, 0, 0, width, height);
    if (intensity <= 0) return;

    // 1. Vertical hold wobble: a slow drift plus a small hash-driven jump a few times a second —
    // like a tape whose hold control can't quite lock the frame in place.
    const jumpTick = Math.floor(timeSec * 6);
    const wobble =
      Math.sin(timeSec * 1.3) * height * 0.0035 * intensity +
      (hash(jumpTick * 3.71) - 0.5) * height * 0.01 * intensity;
    if (Math.abs(wobble) > 0.25) {
      output.drawImage(input, 0, wobble, width, height);
    }

    // 2. Tracking tear: a rare thin band near the top/bottom thirds (where real tracking error
    // shows first), redrawn from a horizontally shifted source. Gated to a fraction of ticks so it
    // reads as an intermittent tape glitch, not a constant stripe.
    const tearTick = Math.floor(timeSec * 4);
    if (hash(tearTick * 1.913) < 0.15 + intensity * 0.3) {
      const band = hash(tearTick * 7.77);
      const nearTop = hash(tearTick * 2.31) < 0.5;
      const y = (nearTop ? band * 0.12 : 0.82 + band * 0.12) * height;
      const h = Math.max(2, (0.01 + hash(tearTick * 5.13) * 0.02) * height);
      const dir = hash(tearTick * 9.17) > 0.5 ? 1 : -1;
      const dx = dir * (0.01 + hash(tearTick * 4.42) * 0.05) * width * (0.4 + intensity);
      output.save();
      output.beginPath();
      output.rect(0, y, width, h);
      output.clip();
      output.drawImage(input, dx, wobble, width, height);
      output.restore();
    }

    // 3. Chromatic bleed: a soft red/cyan double-exposure across the whole frame.
    if (!this.tintCanvas || this.tintCanvas.width !== width || this.tintCanvas.height !== height) {
      this.tintCanvas = new OffscreenCanvas(width, height);
    }
    const tctx = this.tintCanvas.getContext('2d')!;
    const bleedPx = (1.5 + intensity * 3.5) * (width / 1920);

    output.save();
    output.globalCompositeOperation = 'screen';
    output.globalAlpha = 0.1 + intensity * 0.12;

    tctx.clearRect(0, 0, width, height);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, bleedPx, wobble, width, height);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(255,40,40,0.6)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);

    tctx.clearRect(0, 0, width, height);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(input, -bleedPx, wobble, width, height);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = 'rgba(40,220,255,0.6)';
    tctx.fillRect(0, 0, width, height);
    output.drawImage(this.tintCanvas, 0, 0);
    output.restore();

    // 4. Scanlines — stronger and denser than the old version, which topped out at alpha 0.25.
    output.save();
    output.globalAlpha = 0.18 + intensity * 0.35;
    output.fillStyle = '#000000';
    const lineSpacing = Math.max(2, height / 240);
    for (let y = 0; y < height; y += lineSpacing * 2) {
      output.fillRect(0, y, width, lineSpacing);
    }
    output.restore();

    // 5. Bright roll line with a fading trail, drifting slowly down the frame.
    output.save();
    const rollAlpha = 0.12 + intensity * 0.25;
    output.fillStyle = '#ffffff';
    const rollY = ((Math.sin(timeSec * 0.6) * 0.5 + 0.5) * height) | 0;
    const rollH = Math.max(1, height * 0.012);
    output.globalAlpha = rollAlpha;
    output.fillRect(0, rollY, width, rollH);
    output.globalAlpha = rollAlpha * 0.4;
    output.fillRect(0, rollY + rollH, width, rollH * 2);
    output.restore();

    // 6-7. Static grain + head-switching noise bar share one regenerated noise texture.
    const { w: nw, h: nh } = noiseDims(width, height);
    this.regenNoise(nw, nh);
    const noiseImg = this.noiseCanvas as unknown as CanvasImageSource;

    output.save();
    (output as unknown as { imageSmoothingEnabled: boolean }).imageSmoothingEnabled = false;
    output.globalCompositeOperation = 'overlay';
    output.globalAlpha = 0.05 + intensity * 0.08;
    output.drawImage(noiseImg, 0, 0, width, height);
    output.restore();

    const barH = Math.max(2, height * (0.012 + intensity * 0.012));
    const barJitter = (hash(Math.floor(timeSec * 30) * 3.3) - 0.5) * height * 0.006;
    const barY = height - barH + barJitter;
    output.save();
    (output as unknown as { imageSmoothingEnabled: boolean }).imageSmoothingEnabled = false;
    output.globalCompositeOperation = 'source-over';
    output.globalAlpha = 0.35 + intensity * 0.35;
    output.drawImage(noiseImg, 0, barY, width, barH);
    output.restore();
  }

  dispose(): void {
    this.tintCanvas = null;
    this.noiseCanvas = null;
  }
}
