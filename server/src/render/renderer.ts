import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { AudioData } from './analyzer.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import type { Ctx2D } from './effects/BaseEffect.js';
import type { Layer, Transform } from './types.js';

export type { Layer };
export type EffectName = 'spectrum' | 'waveform' | 'circular';

export interface RenderSettings {
  layers: Layer[];
  transform: Transform;
  backgroundColor: string;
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

function toRgba(color: string, alpha: number): string {
  const hex = color.trim().replace('#', '');
  const valid = hex.length === 3 || hex.length === 6;
  if (!valid) return `rgba(10, 10, 15, ${alpha})`;
  const full = hex.length === 3
    ? hex.split('').map(ch => ch + ch).join('')
    : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Render one frame into the given canvas context.
 * Applies the background trail, transform, and all layers in order.
 */
export function renderFrame(
  frameData: AudioData,
  width: number,
  height: number,
  fps: number,
  layers: Layer[],
  transform: Transform,
  backgroundColor: string,
  bgAlpha: number,
  ctx: SKRSContext2D,
): void {
  const alpha = bgAlpha > 0 ? bgAlpha : trailAlpha(fps);

  // 1. Trail / background fill
  ctx.fillStyle = toRgba(backgroundColor, alpha);
  ctx.fillRect(0, 0, width, height);

  const applyTransform = (t: Transform) => {
    const cx = width / 2;
    const cy = height / 2;
    const ox = (t.offsetX / 100) * (width / 2);
    const oy = (t.offsetY / 100) * (height / 2);
    ctx.translate(cx + ox, cy + oy);
    ctx.rotate((t.rotation * Math.PI) / 180);
    const sx = t.scale * t.scaleX * (t.mirrorX ? -1 : 1);
    const sy = t.scale * t.scaleY * (t.mirrorY ? -1 : 1);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -cy);
  };

  // 3. Draw each layer with its own opacity and blend mode
  for (const layer of layers) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    ctx.save();
    if (layer.transform) applyTransform(layer.transform);
    applyTransform(transform);
    const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
      ? layer.customPalette
      : getPalette(layer.palette as PaletteName);
    const effectInstance = effectInstances[layer.effect as EffectName] ?? effectInstances.spectrum;
    effectInstance.draw(ctx, frameData, width, height, colors);
    ctx.restore();
    ctx.restore();
  }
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
