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
  removeWatermark?: boolean;
}

// White miniLogo SVG for watermark overlay
export const WATERMARK_SVG = `<svg width="985" height="657" viewBox="0 0 985 657" xmlns="http://www.w3.org/2000/svg"><path d="M766.249 0L985 419H856.675L794.174 290.64C788.412 279.555 783.093 268.47 778.217 257.386C773.341 246.744 768.465 234.551 763.589 220.806C758.713 234.551 753.837 246.744 748.961 257.386C744.085 268.47 738.766 279.555 733.004 290.64L670.503 419H547.497L766.249 0Z" fill="white"/><path d="M451.751 0L670.503 419H542.178L479.677 290.64C473.915 279.555 468.596 268.47 463.72 257.386C458.844 246.744 453.968 234.551 449.092 220.806C444.216 234.551 439.34 246.744 434.464 257.386C429.588 268.47 424.269 279.555 418.507 290.64L354 419L235 421.5L451.751 0Z" fill="white"/><path d="M547.497 419H670.503L614.999 356.696L547.497 419Z" fill="white"/><path d="M228.472 657L0 219.5H134.028L199.306 353.528C205.324 365.102 210.88 376.676 215.972 388.25C221.065 399.361 226.157 412.093 231.25 426.445C236.343 412.093 241.435 399.361 246.528 388.25C251.62 376.676 257.176 365.102 263.194 353.528L359 181.5L465 185.5C398.5 349.5 317.696 486.146 228.472 657Z" fill="white"/></svg>`;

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
  watermarkImage?: Image | null,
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

  // 4. Watermark overlay — drawn on output canvas after global transform, always in bottom-right
  if (watermarkImage) {
    const wmW = Math.round(width * 0.07);
    const wmH = Math.round(wmW * (657 / 985));
    const pad  = Math.round(width * 0.015);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(
      watermarkImage as unknown as Parameters<typeof ctx.drawImage>[0],
      width - wmW - pad,
      height - wmH - pad,
      wmW,
      wmH,
    );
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
