import { createCanvas, type Image, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import { setCanvasFactory } from '@shared/canvasFactory.js';

setCanvasFactory((w, h) => createCanvas(w, h));
import type { AudioData } from './analyzer.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';
import type { Layer, Transform } from './types.js';
import { effectInstances, type EffectName } from '@shared/effects/registry.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, applyTransform } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';

export type { Layer };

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
  quality: string;
}

function drawImageLayer(
  ctx: SKRSContext2D,
  img: Image,
  layer: Layer,
  audioData: AudioData,
  width: number,
  height: number,
): void {
  const { dx, dy, dw, dh } = computeDrawRect(img.width, img.height, width, height, layer.fit);

  const intensity = layer.pulseIntensity ?? 0.3;
  const pulseScale = layer.pulse
    ? 1 + audioData.energy * intensity * 0.3 * (audioData.isBeat ? 1.5 : 1.0)
    : 1;

  if (pulseScale !== 1) {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-width / 2, -height / 2);
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  if (pulseScale !== 1) ctx.restore();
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
  preloadedImages?: Map<string, Image>,
  workingCtx?: SKRSContext2D,
  workingCanvas?: Canvas,
): void {
  const alpha = bgAlpha > 0 ? bgAlpha : trailAlpha(fps);
  const scale = width / 1920;
  const lw = 1920;
  const lh = Math.round(height / scale);

  // Working canvas (lw×lh, logical pixels) accumulates the trail and composites all layers
  // with their per-layer transforms only. The output ctx then blits the working canvas with
  // the global transform, so it acts on the fully-composited frame — not per-layer.
  // When no working canvas is provided, fall back to rendering directly into ctx (no global transform).
  const wCtx = workingCtx ?? ctx;
  const useScale = !workingCtx; // working canvas is already at logical resolution

  // 1. Trail / background fill
  wCtx.save();
  if (useScale) wCtx.scale(scale, scale);
  wCtx.fillStyle = toRgba(backgroundColor, alpha);
  wCtx.fillRect(0, 0, lw, lh);

  // 2. Draw each layer (per-layer transforms; global transform deferred to step 3)
  for (const layer of layers) {
    if ((layer as { visible?: boolean }).visible === false || layer.opacity === 0) continue;
    wCtx.save();
    wCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    if (layer.transform) applyTransform(wCtx as unknown as Ctx2D, layer.transform, lw, lh);

    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    if (cl > 0 || cr > 0 || ct > 0 || cb > 0) {
      wCtx.beginPath();
      wCtx.rect(cl * lw, ct * lh, (1 - cl - cr) * lw, (1 - ct - cb) * lh);
      wCtx.clip();
    }

    if (layer.layerType === 'image') {
      const img = preloadedImages?.get(layer.id);
      if (img) {
        drawImageLayer(wCtx, img, layer, frameData, lw, lh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(wCtx as unknown as Ctx2D, layer, lw, lh, frameData);
    } else {
      const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette as PaletteName);
      const effectInstance = effectInstances[layer.effect as EffectName] ?? effectInstances.spectrum;
      effectInstance.draw(wCtx as unknown as Ctx2D, frameData, lw, lh, colors);
    }
    wCtx.restore();
  }
  wCtx.restore();

  // 3. Blit working canvas onto output canvas with global transform applied to the whole frame
  if (workingCtx && workingCanvas) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.clearRect(0, 0, lw, lh);
    applyTransform(ctx as unknown as Ctx2D, transform, lw, lh);
    ctx.drawImage(workingCanvas as unknown as Parameters<typeof ctx.drawImage>[0], 0, 0);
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
  (ctx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
  return { canvas, ctx };
}
