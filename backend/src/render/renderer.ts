import { createCanvas, Path2D, type Image, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import { setCanvasFactory } from '@shared/canvasFactory.js';

setCanvasFactory((w, h) => createCanvas(w, h));
import type { AudioData } from './analyzer.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';
import type { Layer, Transform } from './types.js';
import type { BaseEffect, EffectState } from '@shared/effects/BaseEffect.js';
import {
  STATEFUL_EFFECT_NAMES,
  getEffectDefaults,
  getEffectSpectrumCommonDefaults,
  type EffectName,
} from '@shared/effects/registry.js';
import { pruneStatefulEffectCache, resolveEffectInstanceForDraw } from '@shared/effects/perLayerStatefulEffects.js';
import type { BaseSpectrumRenderer } from '@shared/spectrum/BaseSpectrumRenderer.js';
import { pruneStatefulSpectrumCache, renderSpectrum, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyLayerTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale, applyImageShapeClip, isImageClipMaskActive, computeImageClipPanPixelShift } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';

export type { Layer };

export interface RenderSettings {
  layers: Layer[];
  transform: Transform;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  quality: string;
  removeWatermark?: boolean;
  browserRender?: boolean;
  timelineMode?: boolean;
  renderStartSec?: number | null;
  renderEndSec?: number | null;
}

// Full logo paths (viewBox 0 0 4137 455) for watermark overlay
const WATERMARK_PATHS = [
  'M228.472 451.389L0 13.8888H134.028L199.306 147.917C205.324 159.491 210.88 171.065 215.972 182.639C221.065 193.75 226.157 206.482 231.25 220.833C236.343 206.482 241.435 193.75 246.528 182.639C251.62 171.065 257.176 159.491 263.194 147.917L328.472 13.8888H456.944L228.472 451.389Z',
  'M507.899 430.556V13.8888H628.733V430.556H507.899Z',
  'M858.16 444.444C829.919 444.444 801.215 439.815 772.049 430.556C743.345 421.296 720.891 408.796 704.688 393.056L734.549 279.167C747.975 297.685 766.493 313.889 790.104 327.778C814.178 341.667 838.947 348.611 864.41 348.611C881.539 348.611 893.808 345.37 901.215 338.889C909.086 332.407 913.021 324.537 913.021 315.278C913.021 304.63 909.086 296.991 901.215 292.361C893.345 287.268 885.243 283.102 876.91 279.861L818.576 257.639C805.613 252.546 790.799 245.602 774.132 236.806C757.465 228.009 742.882 215.509 730.382 199.306C718.345 183.102 712.326 161.806 712.326 135.417C712.326 111.343 718.345 89.1204 730.382 68.75C742.419 48.3796 759.78 31.9444 782.465 19.4445C805.613 6.4815 833.391 0 865.799 0C895.891 0 923.9 5.09253 949.826 15.2777C976.215 25.4629 995.428 36.8056 1007.47 49.3055L979.688 159.028C963.947 138.657 945.197 123.148 923.438 112.5C902.141 101.389 881.771 95.8334 862.326 95.8334C847.512 95.8334 836.632 98.8426 829.688 104.861C822.743 110.88 819.271 117.824 819.271 125.694C819.271 131.713 821.586 137.731 826.215 143.75C831.308 149.306 839.641 154.398 851.215 159.028L905.382 179.167C921.123 184.722 937.789 192.13 955.382 201.389C973.438 210.648 988.715 223.611 1001.22 240.278C1013.72 256.481 1019.97 278.935 1019.97 307.639C1019.97 347.917 1004.92 380.787 974.826 406.25C945.197 431.713 906.308 444.444 858.16 444.444Z',
  'M1090.91 430.556V13.8888H1211.74V430.556H1090.91Z',
  'M1508.53 444.444C1467.32 444.444 1429.59 434.491 1395.33 414.583C1361.07 394.676 1333.76 367.824 1313.39 334.028C1293.48 300.231 1283.53 262.963 1283.53 222.222C1283.53 181.019 1293.48 143.75 1313.39 110.417C1333.76 76.6203 1361.07 49.7685 1395.33 29.8611C1429.59 9.95369 1467.32 0 1508.53 0C1550.2 0 1587.93 9.95369 1621.72 29.8611C1655.98 49.7685 1683.07 76.6203 1702.97 110.417C1723.34 143.75 1733.53 181.019 1733.53 222.222C1733.53 262.963 1723.34 300.231 1702.97 334.028C1683.07 367.824 1655.98 394.676 1621.72 414.583C1587.93 434.491 1550.2 444.444 1508.53 444.444ZM1508.53 336.111C1529.36 336.111 1548.11 331.019 1564.78 320.833C1581.91 310.648 1595.33 296.991 1605.06 279.861C1615.24 262.268 1620.33 243.056 1620.33 222.222C1620.33 200.926 1615.24 181.713 1605.06 164.583C1595.33 147.454 1581.91 133.796 1564.78 123.611C1548.11 113.426 1529.36 108.333 1508.53 108.333C1487.7 108.333 1468.71 113.426 1451.58 123.611C1434.92 133.796 1421.49 147.454 1411.31 164.583C1401.58 181.713 1396.72 200.926 1396.72 222.222C1396.72 243.056 1401.58 262.268 1411.31 279.861C1421.49 296.991 1434.92 310.648 1451.58 320.833C1468.71 331.019 1487.7 336.111 1508.53 336.111Z',
  'M2636.84 448.445C2607.67 448.445 2580.13 441.5 2554.2 427.611C2528.28 413.26 2507.21 392.658 2491.01 365.806C2475.27 338.491 2467.4 305.621 2467.4 267.195V17.889H2588.23V251.223C2588.23 274.371 2595.17 294.972 2609.06 313.028C2623.42 331.084 2643.32 340.111 2668.79 340.111C2689.62 340.111 2708.14 332.704 2724.34 317.889C2741.01 302.611 2749.34 280.852 2749.34 252.611V17.889H2870.17V434.556H2760.45V390.806C2745.64 409.324 2727.35 423.676 2705.59 433.861C2684.3 443.584 2661.38 448.445 2636.84 448.445Z',
  'M3098.86 448.445C3070.62 448.445 3041.92 443.815 3012.75 434.556C2984.05 425.297 2961.6 412.797 2945.39 397.056L2975.25 283.167C2988.68 301.685 3007.2 317.889 3030.81 331.778C3054.88 345.667 3079.65 352.611 3105.11 352.611C3122.24 352.611 3134.51 349.371 3141.92 342.889C3149.79 336.408 3153.72 328.537 3153.72 319.278C3153.72 308.63 3149.79 300.991 3141.92 296.361C3134.05 291.269 3125.95 287.102 3117.61 283.861L3059.28 261.639C3046.32 256.546 3031.5 249.602 3014.84 240.806C2998.17 232.009 2983.59 219.509 2971.09 203.306C2959.05 187.102 2953.03 165.806 2953.03 139.417C2953.03 115.343 2959.05 93.1206 2971.09 72.7502C2983.12 52.3799 3000.48 35.9447 3023.17 23.4447C3046.32 10.4817 3074.1 4.00024 3106.5 4.00024C3136.6 4.00024 3164.6 9.09277 3190.53 19.278C3216.92 29.4631 3236.13 40.8058 3248.17 53.3058L3220.39 163.028C3204.65 142.658 3185.9 127.148 3164.14 116.5C3142.85 105.389 3122.47 99.8336 3103.03 99.8336C3088.22 99.8336 3077.34 102.843 3070.39 108.861C3063.45 114.88 3059.97 121.824 3059.97 129.695C3059.97 135.713 3062.29 141.732 3066.92 147.75C3072.01 153.306 3080.35 158.398 3091.92 163.028L3146.09 183.167C3161.83 188.722 3178.49 196.13 3196.09 205.389C3214.14 214.648 3229.42 227.611 3241.92 244.278C3254.42 260.482 3260.67 282.935 3260.67 311.639C3260.67 351.917 3245.62 384.787 3215.53 410.25C3185.9 435.713 3147.01 448.445 3098.86 448.445Z',
  'M3534.39 448.445C3493.19 448.445 3455.45 438.491 3421.19 418.584C3386.94 398.676 3359.62 371.824 3339.25 338.028C3319.34 304.232 3309.39 266.963 3309.39 226.223C3309.39 185.019 3319.34 147.75 3339.25 114.417C3359.62 80.6206 3386.94 53.7687 3421.19 33.8613C3455.45 13.9539 3493.19 4.00024 3534.39 4.00024C3576.06 4.00024 3613.79 13.9539 3647.58 33.8613C3681.84 53.7687 3708.93 80.6206 3728.83 114.417C3749.2 147.75 3759.39 185.019 3759.39 226.223C3759.39 266.963 3749.2 304.232 3728.83 338.028C3708.93 371.824 3681.84 398.676 3647.58 418.584C3613.79 438.491 3576.06 448.445 3534.39 448.445ZM3534.39 340.111C3555.22 340.111 3573.97 335.019 3590.64 324.834C3607.77 314.648 3621.19 300.991 3630.92 283.861C3641.1 266.269 3646.19 247.056 3646.19 226.223C3646.19 204.926 3641.1 185.713 3630.92 168.584C3621.19 151.454 3607.77 137.797 3590.64 127.611C3573.97 117.426 3555.22 112.334 3534.39 112.334C3513.56 112.334 3494.57 117.426 3477.44 127.611C3460.78 137.797 3447.35 151.454 3437.17 168.584C3427.44 185.713 3422.58 204.926 3422.58 226.223C3422.58 247.056 3427.44 266.269 3437.17 283.861C3447.35 300.991 3460.78 314.648 3477.44 324.834C3494.57 335.019 3513.56 340.111 3534.39 340.111Z',
  'M2238.25 10.5565L2457 429.557H2328.67L2266.17 301.196C2260.41 290.111 2255.09 279.027 2250.22 267.942C2245.34 257.301 2240.46 245.108 2235.59 231.363C2230.71 245.108 2225.84 257.301 2220.96 267.942C2216.09 279.027 2210.77 290.111 2205 301.196L2142.5 429.557H2019.5L2238.25 10.5565Z',
  'M1923.75 10.5565L2142.5 429.557H2014.18L1951.68 301.196C1945.91 290.111 1940.6 279.027 1935.72 267.942C1930.84 257.301 1925.97 245.108 1921.09 231.363C1916.22 245.108 1911.34 257.301 1906.46 267.942C1901.59 279.027 1896.27 290.111 1890.51 301.196L1828.01 429.557H1705L1923.75 10.5565Z',
  'M2019.5 429.557H2142.5L2081 311.753L2019.5 429.557Z',
  'M4137 455L3876 190L3915 200V440.906H3805V4L4033 213.5V18.0938H4137V455Z',
];

const pulseCropCache = new Map<string, { canvas: Canvas; ctx: SKRSContext2D; w: number; h: number }>();
const statefulEffectDrawCache = new Map<string, BaseEffect>();
const statefulSpectrumDrawCache = new Map<string, BaseSpectrumRenderer>();

/**
 * Restore captured JS state for stateful effects before warmup / chunk starts.
 * Keys are layer ids (legacy checkpoints may still use effect-name keys for a single layer).
 */
export function applyCapturedStatefulEffectStates(
  states: Record<string, EffectState> | undefined,
  layers: Layer[],
): void {
  if (!states) return;
  for (const layer of layers) {
    const eName = (layer.effect ?? '') as EffectName;
    if (!STATEFUL_EFFECT_NAMES.has(eName)) continue;
    const st = states[layer.id] ?? states[eName];
    if (st) {
      resolveEffectInstanceForDraw(statefulEffectDrawCache, layer.id, eName).setState(st);
    }
  }
}

export function resetRendererState(): void {
  pulseCropCache.clear();
  statefulEffectDrawCache.clear();
  statefulSpectrumDrawCache.clear();
  layerPrevAudio.clear();
  globalPrevAudio = null;
  postFxCanvas = null;
  postFxCtx = null;
}

const layerPrevAudio = new Map<string, AudioData>();
let globalPrevAudio: AudioData | null = null;
let postFxCanvas: Canvas | null = null;
let postFxCtx: SKRSContext2D | null = null;
let watermarkCache: { width: number; height: number; canvas: Canvas } | null = null;

function getWatermarkCanvas(renderWidth: number): { canvas: Canvas; width: number; height: number } {
  const wmW = Math.max(1, Math.round(renderWidth * 0.2));
  const wmH = Math.max(1, Math.round(wmW * (455 / 4137)));
  if (watermarkCache && watermarkCache.width === wmW && watermarkCache.height === wmH) {
    return watermarkCache;
  }

  // Draw all paths onto an offscreen canvas first to avoid alpha compounding.
  const wmCanvas = createCanvas(wmW, wmH);
  const wmCtx = wmCanvas.getContext('2d');
  wmCtx.scale(wmW / 4137, wmW / 4137);
  (wmCtx as unknown as { fillStyle: string }).fillStyle = 'white';
  for (const d of WATERMARK_PATHS) {
    wmCtx.fill(new Path2D(d));
  }
  watermarkCache = { width: wmW, height: wmH, canvas: wmCanvas };
  return watermarkCache;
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
  const { px, py } = computeImageClipPanPixelShift(layer, width, height, dx, dy, dw, dh);

  const pulseScale = computePulseScale(audioData, layer.pulseIntensity ?? 0.3, layer.pulse);

  if (isImageClipMaskActive(layer)) {
    applyImageShapeClip(ctx as unknown as Ctx2D, layer, width, height, audioData);
  }
  if (pulseScale !== 1) {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-width / 2, -height / 2);
  }
  ctx.drawImage(img, dx + px, dy + py, dw, dh);
  if (pulseScale !== 1) ctx.restore();
}

/**
 * Render one frame into the given canvas context.
 * Applies the background trail, transform, and all layers in order.
 */
export function renderFrame(
  frameData: AudioData,
  globalSensitivity: number,
  globalSmoothing: number,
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
  showWatermark?: boolean,
  timelineMode?: boolean,
  currentTimeSec?: number,
): void {
  const alpha = bgAlpha > 0 ? bgAlpha : trailAlpha(fps);
  const scale = width / 1920;
  const lw = 1920;
  const lh = Math.round(height / scale);

  pruneStatefulEffectCache(statefulEffectDrawCache, layers);
  pruneStatefulSpectrumCache(statefulSpectrumDrawCache, layers);

  // Working canvas (lw×lh, logical pixels) accumulates the trail and composites all layers
  // with their per-layer transforms only. The output ctx then blits the working canvas with
  // the global transform, so it acts on the fully-composited frame — not per-layer.
  // When no working canvas is provided, fall back to rendering directly into ctx (no global transform).
  const wCtx = workingCtx ?? ctx;
  const useScale = !workingCtx; // working canvas is already at logical resolution
  if (!postFxCanvas || postFxCanvas.width !== lw || postFxCanvas.height !== lh) {
    postFxCanvas = createCanvas(lw, lh);
    postFxCtx = postFxCanvas.getContext('2d');
    (postFxCtx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
  }
  const fxCtx = postFxCtx!;

  // 1. Trail / background fill
  wCtx.save();
  if (useScale) wCtx.scale(scale, scale);
  wCtx.fillStyle = toRgba(backgroundColor, alpha);
  wCtx.fillRect(0, 0, lw, lh);
  const globalFrameData = applyAudioSettings(frameData, globalSensitivity, globalSmoothing, globalPrevAudio ?? undefined);
  globalPrevAudio = globalFrameData;

  // 2. Draw each layer (per-layer transforms; global transform deferred to step 3)
  for (const layer of layers) {
    if ((layer as { visible?: boolean }).visible === false || layer.opacity === 0) continue;
    if (timelineMode && currentTimeSec !== undefined) {
      if (layer.startTime != null && currentTimeSec < layer.startTime) continue;
      if (layer.endTime   != null && currentTimeSec >= layer.endTime)  continue;
    }

    // Apply per-layer sensitivity and smoothing overrides
    let layerFrameData = globalFrameData;
    if (hasDistinctLayerAudioSettings(layer, globalSensitivity, globalSmoothing)) {
      layerFrameData = applyAudioSettings(
        frameData,
        layer.layerSensitivity ?? globalSensitivity,
        layer.layerSmoothing ?? globalSmoothing,
        layerPrevAudio.get(layer.id),
      );
      layerPrevAudio.set(layer.id, layerFrameData);
    } else {
      layerPrevAudio.delete(layer.id);
    }

    const postFxFilter = buildLayerPostFxFilter(layer);
    const targetCtx = postFxFilter ? fxCtx : wCtx;
    if (postFxFilter) {
      targetCtx.clearRect(0, 0, lw, lh);
    }

    targetCtx.save();
    if (!postFxFilter) {
      targetCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      targetCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    }
    applyLayerTransform(
      targetCtx as unknown as Ctx2D,
      layer,
      lw,
      lh,
      typeof currentTimeSec === 'number' && Number.isFinite(currentTimeSec) ? currentTimeSec : 0,
    );

    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
    const pulseNeedsPrecomposite =
      layer.layerType === 'image'
        ? hasCrop || isImageClipMaskActive(layer)
        : hasCrop;
    const needsPulseCrop = !!(
      layer.pulse
      && pulseNeedsPrecomposite
      && (layer.layerType === 'image' || layer.layerType === 'text' || layer.text !== undefined)
    );
    const usesBuiltinPulse =
      layer.layerType === 'image'
      || layer.layerType === 'text'
      || layer.text !== undefined
      || layer.layerType === 'shape';
    const applyGenericPulse = !!(layer.pulse && !needsPulseCrop && !usesBuiltinPulse);
    if (hasCrop && !needsPulseCrop) {
      targetCtx.beginPath();
      targetCtx.rect(cl * lw, ct * lh, (1 - cl - cr) * lw, (1 - ct - cb) * lh);
      targetCtx.clip();
    }
    if (applyGenericPulse) {
      const pulseScale = computePulseScale(layerFrameData, layer.pulseIntensity ?? 0.3, true);
      if (pulseScale !== 1) {
        targetCtx.translate(lw / 2, lh / 2);
        targetCtx.scale(pulseScale, pulseScale);
        targetCtx.translate(-lw / 2, -lh / 2);
      }
    }

    if (needsPulseCrop) {
      const cropW = Math.max(1, Math.round((1 - cl - cr) * lw));
      const cropH = Math.max(1, Math.round((1 - ct - cb) * lh));
      let entry = pulseCropCache.get(layer.id);
      if (!entry || entry.w !== cropW || entry.h !== cropH) {
        const canvas = createCanvas(cropW, cropH);
        const ctx = canvas.getContext('2d');
        (ctx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
        entry = { canvas, ctx, w: cropW, h: cropH };
        pulseCropCache.set(layer.id, entry);
      }
      const cCtx = entry.ctx;
      cCtx.clearRect(0, 0, cropW, cropH);
      cCtx.save();
      cCtx.translate(-cl * lw, -ct * lh);
      if (layer.layerType === 'image') {
        const img = preloadedImages?.get(layer.id);
        if (img) {
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(
              cCtx as unknown as Ctx2D,
              layer,
              lw,
              lh,
              layerFrameData,
              lw / 2 - cl * lw,
              lh / 2 - ct * lh,
            );
          }
          const { dx, dy, dw, dh } = computeDrawRect(img.width, img.height, lw, lh, layer.fit);
          const { px, py } = computeImageClipPanPixelShift(layer, lw, lh, dx, dy, dw, dh);
          cCtx.drawImage(img, dx + px, dy + py, dw, dh);
        }
      } else {
        drawText(cCtx as unknown as Ctx2D, layer, lw, lh, null);
      }
      cCtx.restore();

      const pulseScale = computePulseScale(layerFrameData, layer.pulseIntensity ?? 0.3, layer.pulse);
      if (pulseScale !== 1) {
        targetCtx.save();
        targetCtx.translate(lw / 2, lh / 2);
        targetCtx.scale(pulseScale, pulseScale);
        targetCtx.translate(-lw / 2, -lh / 2);
      }
      targetCtx.drawImage(entry.canvas, cl * lw, ct * lh);
      if (pulseScale !== 1) targetCtx.restore();
    } else if (layer.layerType === 'spectrum') {
      const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette as PaletteName);
      renderSpectrum(
        targetCtx as unknown as Ctx2D,
        layerFrameData,
        lw,
        lh,
        colors,
        (layer.spectrumStyle ?? 'bars') as SpectrumStyle,
        layer.spectrumCommon,
        layer.spectrumParams,
        { cache: statefulSpectrumDrawCache, layerId: layer.id },
      );
    } else if (layer.layerType === 'shape') {
      drawShape(targetCtx as unknown as Ctx2D, layer, lw, lh, layerFrameData);
    } else if (layer.layerType === 'image') {
      const img = preloadedImages?.get(layer.id);
      if (img) {
        drawImageLayer(targetCtx, img, layer, layerFrameData, lw, lh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(targetCtx as unknown as Ctx2D, layer, lw, lh, layerFrameData);
    } else {
      const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette as PaletteName);
      const effectName = (layer.effect ?? 'waveform') as EffectName;
      const effectInstance = resolveEffectInstanceForDraw(statefulEffectDrawCache, layer.id, effectName);
      const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
      const tunedData = applySpectrumCommonSettings(
        layerFrameData,
        { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
      );
      effectInstance.draw(targetCtx as unknown as Ctx2D, tunedData, lw, lh, colors, effectParams);
    }
    targetCtx.restore();

    if (postFxFilter) {
      wCtx.save();
      wCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      (wCtx as unknown as Ctx2D).filter = postFxFilter;
      wCtx.drawImage(postFxCanvas as unknown as Parameters<typeof wCtx.drawImage>[0], 0, 0);
      (wCtx as unknown as Ctx2D).filter = 'none';
      wCtx.restore();
    }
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
  if (showWatermark) {
    const watermark = getWatermarkCanvas(width);
    const pad = Math.round(width * 0.015);
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(
      watermark.canvas as unknown as Parameters<typeof ctx.drawImage>[0],
      width - watermark.width - pad,
      height - watermark.height - pad,
      watermark.width,
      watermark.height,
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
