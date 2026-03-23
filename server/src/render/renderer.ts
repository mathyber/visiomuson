import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { AudioData } from './analyzer.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import type { Ctx2D } from './effects/BaseEffect.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular';

export interface Transform {
  rotation: number;
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
}

export interface RenderSettings {
  effect: EffectName;
  palette: PaletteName;
  transform: Transform;
  sensitivity: number;
  smoothing: number;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
}

const effectInstances = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
};

/**
 * Compute the trail alpha from FPS — same formula as OfflineRenderWorker.
 * Higher FPS = lighter trails to maintain consistent visual decay.
 */
function trailAlpha(fps: number): number {
  return 1 - Math.pow(0.15, 60 / fps);
}

/**
 * Render one frame into the given canvas context.
 * Applies the background trail, transform, and the chosen effect.
 */
export function renderFrame(
  frameData: AudioData,
  width: number,
  height: number,
  fps: number,
  effect: EffectName,
  palette: PaletteName,
  transform: Transform,
  bgAlpha: number,
  ctx: SKRSContext2D,
): void {
  const alpha = bgAlpha > 0 ? bgAlpha : trailAlpha(fps);
  const colors = getPalette(palette);
  const effectInstance = effectInstances[effect];

  // 1. Trail / background fill
  ctx.fillStyle = `rgba(10, 10, 15, ${alpha})`;
  ctx.fillRect(0, 0, width, height);

  // 2. Apply transform
  ctx.save();

  const cx = width / 2;
  const cy = height / 2;

  const ox = (transform.offsetX / 100) * (width / 2);
  const oy = (transform.offsetY / 100) * (height / 2);
  ctx.translate(cx + ox, cy + oy);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(
    transform.scale * (transform.mirrorX ? -1 : 1),
    transform.scale * (transform.mirrorY ? -1 : 1),
  );
  ctx.translate(-cx, -cy);

  // 3. Draw effect
  effectInstance.draw(ctx, frameData, width, height, colors);

  // 4. Restore transform
  ctx.restore();
}

/**
 * Create a canvas + context pair for the render pipeline.
 */
export function createRenderCanvas(
  width: number,
  height: number,
): { canvas: Canvas; ctx: SKRSContext2D } {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}
