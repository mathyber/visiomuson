import { Muxer as WebmMuxer, ArrayBufferTarget as WebmBufferTarget } from 'webm-muxer';
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4BufferTarget } from 'mp4-muxer';
import { getPalette } from '../visualizer/palettes.js';
import type { BaseEffect } from '@shared/effects/BaseEffect.js';
import { getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';
import { pruneStatefulEffectCache, resolveEffectInstanceForDraw } from '@shared/effects/perLayerStatefulEffects.js';
import type { BaseSpectrumRenderer } from '@shared/spectrum/BaseSpectrumRenderer.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  pruneStatefulSpectrumCache,
  renderSpectrum,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import { buildGoogleFontCssRequestUrl, collectLayerText, getFontDef, parseWoff2Url, RENDER_FALLBACK_FONTS } from '../visualizer/fonts.js';
import { buildFontTextHint } from '@shared/fontTextHint.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale, applyImageShapeClip, isImageClipMaskActive, computeImageClipPanPixelShift } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';

// ── Types ────────────────────────────────────────────────────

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

type InitMsg = {
  type: 'init';
  canvas: OffscreenCanvas;
  width: number; height: number; fps: number; totalFrames: number;
  videoBitrate: number;
  audioSampleRate: number; audioChannels: number;
  layers: Layer[]; transform: EffectTransform; backgroundColor: string;
  sensitivity: number; smoothing: number;
  removeWatermark?: boolean;
  timelineMode?: boolean;
  /** MP4 (H.264+AAC) when supported on main thread; otherwise WebM (VP9+Opus). */
  format: 'mp4' | 'webm';
  /** Required when `format === 'mp4'` — from `VideoEncoder.isConfigSupported`. */
  videoCodec?: string;
};
type PrerollMsg  = { type: 'preroll'; currentTimeSec: number; audioData: AudioData };
type FrameMsg    = { type: 'frame'; frameIndex: number; currentTimeSec: number; audioData: AudioData };
type AudioPCMMsg = { type: 'audioPCM'; left: Float32Array; right: Float32Array; sampleRate: number; numFrames: number };
type WorkerInMsg = InitMsg | PrerollMsg | FrameMsg | AudioPCMMsg;

// ── Render state ──────────────────────────────────────────────

const statefulEffectCache = new Map<string, BaseEffect>();
const statefulSpectrumCache = new Map<string, BaseSpectrumRenderer>();

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvas: OffscreenCanvas | null = null;
let width = 0, height = 0, fps = 30, totalFrames = 0;
let showWatermark = true;
let bgAlpha = trailAlpha(30);
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let backgroundColor = '#0a0a0f';
let globalSensitivity = DEFAULT_AUDIO_SENSITIVITY;
let globalSmoothing = DEFAULT_AUDIO_SMOOTHING;
let workingCanvas: OffscreenCanvas | null = null;
let workingCtx: OffscreenCanvasRenderingContext2D | null = null;
let postFxCanvas: OffscreenCanvas | null = null;
let postFxCtx: OffscreenCanvasRenderingContext2D | null = null;
let videoEncoder: VideoEncoder | null = null;
let audioEncoder: AudioEncoder | null = null;
let muxer: WebmMuxer<WebmBufferTarget> | Mp4Muxer<Mp4BufferTarget> | null = null;
let exportContainer: 'mp4' | 'webm' = 'webm';
/** Opus: ~20 ms frames; AAC-LC: 1024 samples per frame @ any supported rate */
let audioPcmChunkSamples = 960;
let framesEncoded = 0;
let audioReady = false;
let videoReady = false;
let timelineMode = false;

const imageBitmapCache = new Map<string, ImageBitmap>();
const loadedFonts = new Set<string>();
const loadedCharsByFamily = new Map<string, Set<string>>();
const pulseCropCache = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; w: number; h: number }>();
const layerPrevAudio = new Map<string, AudioData>();
let globalPrevAudio: AudioData | null = null;

// ── Helpers ───────────────────────────────────────────────────

const imageLoadedUrlById = new Map<string, string>();

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) {
      bmp.close();
      imageBitmapCache.delete(id);
      imageLoadedUrlById.delete(id);
    }
  }
  for (const layer of newLayers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        bmp.close();
        imageBitmapCache.delete(layer.id);
      }
      imageLoadedUrlById.delete(layer.id);
      continue;
    }
    if (imageLoadedUrlById.get(layer.id) === layer.imageDataUrl && imageBitmapCache.has(layer.id)) {
      continue;
    }
    const old = imageBitmapCache.get(layer.id);
    if (old) {
      old.close();
      imageBitmapCache.delete(layer.id);
    }
    try {
      const resp = await fetch(layer.imageDataUrl);
      const blob = await resp.blob();
      const bmp = await createImageBitmap(blob);
      imageBitmapCache.set(layer.id, bmp);
      imageLoadedUrlById.set(layer.id, layer.imageDataUrl);
    } catch { /* skip if image fails to load */ }
  }
}

async function syncFonts(newLayers: Layer[]): Promise<void> {
  const textHint = buildFontTextHint(collectLayerText(newLayers));
  const families = new Set<string>(RENDER_FALLBACK_FONTS);
  for (const layer of newLayers) {
    if (layer.layerType === 'text' && layer.fontFamily) families.add(layer.fontFamily);
  }

  const hasAllChars = (family: string): boolean => {
    const set = loadedCharsByFamily.get(family);
    if (!set) return false;
    for (const ch of textHint) {
      if (!set.has(ch)) return false;
    }
    return true;
  };

  const markCharsLoaded = (family: string): void => {
    let set = loadedCharsByFamily.get(family);
    if (!set) {
      set = new Set<string>();
      loadedCharsByFamily.set(family, set);
    }
    for (const ch of textHint) set.add(ch);
  };

  for (const family of families) {
    if (loadedFonts.has(family) && hasAllChars(family)) continue;
    const font = getFontDef(family);
    if (!font) {
      loadedFonts.add(family);
      markCharsLoaded(family);
      continue;
    }
    try {
      let src: string | null = null;
      if (font.source === 'builtin' && font.builtinFile) {
        src = `/fonts/${font.builtinFile}`;
      } else if (font.source === 'google' && font.googleCssUrl) {
        const cssUrl = buildGoogleFontCssRequestUrl(font.googleCssUrl, textHint);
        const css = await fetch(cssUrl).then(r => r.text());
        src = parseWoff2Url(css, family);
      }
      if (src) {
        const face = new FontFace(family, `url(${src})`);
        await face.load();
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      }
      loadedFonts.add(family);
      markCharsLoaded(family);
    } catch {
      loadedFonts.add(family);
      markCharsLoaded(family);
    }
  }
}

function renderScene(data: AudioData, currentTimeSec = 0): void {
  if (!ctx) return;
  // Normalize to 1920 logical pixels — matches server renderer and VisualizerWorker
  const LW = 1920;
  const scale = width / LW;
  const lh = Math.round(height / scale);

  // Ensure working canvas matches current logical dimensions.
  if (!workingCanvas || workingCanvas.width !== LW || workingCanvas.height !== lh) {
    workingCanvas = new OffscreenCanvas(LW, lh);
    workingCtx = workingCanvas.getContext('2d')!;
    workingCtx.imageSmoothingQuality = 'high';
  }
  const wCtx = workingCtx!;
  if (!postFxCanvas || postFxCanvas.width !== LW || postFxCanvas.height !== lh) {
    postFxCanvas = new OffscreenCanvas(LW, lh);
    postFxCtx = postFxCanvas.getContext('2d')!;
    postFxCtx.imageSmoothingQuality = 'high';
  }
  const fxCtx = postFxCtx!;

  pruneStatefulEffectCache(statefulEffectCache, layers);
  pruneStatefulSpectrumCache(statefulSpectrumCache, layers);

  // 1. Render background trail + all layers into working canvas (per-layer transforms only)
  wCtx.fillStyle = toRgba(backgroundColor, bgAlpha);
  wCtx.fillRect(0, 0, LW, lh);
  const globalData = applyAudioSettings(data, globalSensitivity, globalSmoothing, globalPrevAudio ?? undefined);
  globalPrevAudio = globalData;
  for (const layer of layers) {
    if (layer.visible === false || layer.opacity === 0) continue;
    if (timelineMode) {
      if (layer.startTime != null && currentTimeSec < layer.startTime) continue;
      if (layer.endTime   != null && currentTimeSec >= layer.endTime)  continue;
    }

    // Apply per-layer sensitivity and smoothing overrides
    let layerData = globalData;
    if (hasDistinctLayerAudioSettings(layer, globalSensitivity, globalSmoothing)) {
      layerData = applyAudioSettings(
        data,
        layer.layerSensitivity ?? globalSensitivity,
        layer.layerSmoothing ?? globalSmoothing,
        layerPrevAudio.get(layer.id),
      );
      layerPrevAudio.set(layer.id, layerData);
    } else {
      layerPrevAudio.delete(layer.id);
    }

    const postFxFilter = buildLayerPostFxFilter(layer);
    const targetCtx = postFxFilter ? fxCtx : wCtx;
    if (postFxFilter) {
      targetCtx.clearRect(0, 0, LW, lh);
    }

    targetCtx.save();
    if (!postFxFilter) {
      targetCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      targetCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    }
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    applyTransform(targetCtx as unknown as Ctx2D, layerTransform, LW, lh);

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
      targetCtx.rect(cl * LW, ct * lh, (1 - cl - cr) * LW, (1 - ct - cb) * lh);
      targetCtx.clip();
    }
    if (applyGenericPulse) {
      const pulseScale = computePulseScale(layerData, layer.pulseIntensity ?? 0.3, true);
      if (pulseScale !== 1) {
        targetCtx.translate(LW / 2, lh / 2);
        targetCtx.scale(pulseScale, pulseScale);
        targetCtx.translate(-LW / 2, -lh / 2);
      }
    }

    if (needsPulseCrop) {
      const cropW = Math.max(1, Math.round((1 - cl - cr) * LW));
      const cropH = Math.max(1, Math.round((1 - ct - cb) * lh));
      let entry = pulseCropCache.get(layer.id);
      if (!entry || entry.w !== cropW || entry.h !== cropH) {
        const canvas = new OffscreenCanvas(cropW, cropH);
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        entry = { canvas, ctx, w: cropW, h: cropH };
        pulseCropCache.set(layer.id, entry);
      }
      const cCtx = entry.ctx;
      cCtx.clearRect(0, 0, cropW, cropH);
      cCtx.save();
      cCtx.translate(-cl * LW, -ct * lh);

      if (layer.layerType === 'image') {
        const bmp = imageBitmapCache.get(layer.id);
        if (bmp) {
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(
              cCtx as unknown as Ctx2D,
              layer,
              LW,
              lh,
              layerData,
              LW / 2 - cl * LW,
              lh / 2 - ct * lh,
            );
          }
          const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, LW, lh, layer.fit);
          const { px, py } = computeImageClipPanPixelShift(layer, LW, lh, dx, dy, dw, dh);
          cCtx.drawImage(bmp, dx + px, dy + py, dw, dh);
        }
      } else {
        drawText(cCtx as unknown as Ctx2D, layer, LW, lh, null);
      }
      cCtx.restore();

      const pulseScale = computePulseScale(layerData, layer.pulseIntensity ?? 0.3, layer.pulse);
      if (pulseScale !== 1) {
        targetCtx.translate(LW / 2, lh / 2);
        targetCtx.scale(pulseScale, pulseScale);
        targetCtx.translate(-LW / 2, -lh / 2);
      }
      targetCtx.drawImage(entry.canvas, cl * LW, ct * lh);
    } else if (layer.layerType === 'spectrum') {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      renderSpectrum(
        targetCtx as unknown as Ctx2D,
        layerData,
        LW,
        lh,
        palette,
        (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
        layer.spectrumCommon,
        layer.spectrumParams,
        { cache: statefulSpectrumCache, layerId: layer.id },
      );
    } else if (layer.layerType === 'shape') {
      drawShape(targetCtx as unknown as Ctx2D, layer, LW, lh, layerData);
    } else if (layer.layerType === 'image') {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        if (isImageClipMaskActive(layer)) {
          applyImageShapeClip(targetCtx as unknown as Ctx2D, layer, LW, lh, layerData);
        }
        const pulseScale = computePulseScale(layerData, layer.pulseIntensity ?? 0.3, layer.pulse);
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, LW, lh, layer.fit);
        const { px, py } = computeImageClipPanPixelShift(layer, LW, lh, dx, dy, dw, dh);
        if (pulseScale !== 1) {
          targetCtx.translate(LW / 2, lh / 2);
          targetCtx.scale(pulseScale, pulseScale);
          targetCtx.translate(-LW / 2, -lh / 2);
        }
        targetCtx.drawImage(bmp, dx + px, dy + py, dw, dh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(targetCtx as unknown as Ctx2D, layer, LW, lh, layerData);
    } else {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      const effectName = (layer.effect ?? 'waveform') as EffectName;
      const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
      const tunedData = applySpectrumCommonSettings(
        layerData,
        { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
      );
      resolveEffectInstanceForDraw(statefulEffectCache, layer.id, effectName).draw(
        targetCtx as unknown as Ctx2D,
        tunedData,
        LW,
        lh,
        palette,
        effectParams,
      );
    }

    targetCtx.restore();

    if (postFxFilter) {
      wCtx.save();
      wCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      wCtx.filter = postFxFilter;
      wCtx.drawImage(postFxCanvas!, 0, 0);
      wCtx.filter = 'none';
      wCtx.restore();
    }
  }

  // 2. Blit working canvas onto output canvas with global transform applied.
  ctx.save();
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, LW, lh);
  applyTransform(ctx as unknown as Ctx2D, globalTransform, LW, lh);
  ctx.drawImage(workingCanvas, 0, 0);
  ctx.restore();

  // 3. Watermark overlay — always in bottom-right, after global transform
  if (showWatermark) {
    const wmW = Math.round(width * 0.2);
    const wmH = Math.round(wmW * (455 / 4137));
    const pad  = Math.round(width * 0.015);
    const s    = wmW / 4137;
    // Draw all paths onto an offscreen canvas first (full opacity) to avoid
    // alpha compounding where overlapping paths meet (e.g. the "M" triangle).
    const wmCanvas = new OffscreenCanvas(wmW, wmH);
    const wmCtx = wmCanvas.getContext('2d')!;
    wmCtx.scale(s, s);
    wmCtx.fillStyle = 'white';
    for (const d of WATERMARK_PATHS) {
      wmCtx.fill(new Path2D(d));
    }
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.drawImage(wmCanvas, width - wmW - pad, height - wmH - pad, wmW, wmH);
    ctx.restore();
  }
}

function tryFinalize(): void {
  if (!audioReady || !videoReady || !muxer) return;
  try {
    muxer.finalize();
    const buffer = muxer.target.buffer;
    self.postMessage(
      { type: 'complete', buffer, format: exportContainer },
      { transfer: [buffer] },
    );
  } catch (err) {
    self.postMessage({ type: 'error', message: `Muxer finalize failed: ${err}` });
  }
}

// ── Message handler ───────────────────────────────────────────

self.onmessage = async (e: MessageEvent<WorkerInMsg>) => {
  const msg = e.data;

  switch (msg.type) {

    case 'init': {
      // Codec requires even dimensions
      width = msg.width % 2 === 0 ? msg.width : msg.width - 1;
      height = msg.height % 2 === 0 ? msg.height : msg.height - 1;
      fps = msg.fps; totalFrames = msg.totalFrames;
      bgAlpha = trailAlpha(fps);
      layers = msg.layers;
      globalTransform = msg.transform;
      backgroundColor = msg.backgroundColor;
      globalSensitivity = msg.sensitivity;
      globalSmoothing = msg.smoothing;
      canvas = msg.canvas;
      ctx = canvas.getContext('2d');
      if (ctx) ctx.imageSmoothingQuality = 'high';
      framesEncoded = 0; audioReady = false; videoReady = false;
      showWatermark = !msg.removeWatermark;
      timelineMode = !!msg.timelineMode;
      globalPrevAudio = null;
      layerPrevAudio.clear();
      pulseCropCache.clear();
      postFxCanvas = null;
      postFxCtx = null;

      exportContainer = msg.format;
      if (msg.format === 'mp4') {
        const target = new Mp4BufferTarget();
        muxer = new Mp4Muxer({
          target,
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset',
          video: { codec: 'avc', width, height, frameRate: msg.fps },
          audio: { codec: 'aac', numberOfChannels: msg.audioChannels, sampleRate: msg.audioSampleRate },
        });
        audioPcmChunkSamples = 1024;
      } else {
        const target = new WebmBufferTarget();
        muxer = new WebmMuxer({
          target,
          video: { codec: 'V_VP9', width, height, frameRate: msg.fps },
          audio: { codec: 'A_OPUS', numberOfChannels: msg.audioChannels, sampleRate: msg.audioSampleRate },
          firstTimestampBehavior: 'offset',
        });
        audioPcmChunkSamples = Math.round(msg.audioSampleRate * 0.02);
      }

      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer!.addVideoChunk(chunk, meta),
        error: (err) => self.postMessage({ type: 'error', message: String(err) }),
      });
      if (msg.format === 'mp4') {
        const avc = msg.videoCodec ?? 'avc1.42001E';
        videoEncoder.configure({
          codec: avc,
          width, height,
          bitrate: msg.videoBitrate,
          framerate: msg.fps,
        });
      } else {
        videoEncoder.configure({
          codec: 'vp09.00.10.08',
          width, height,
          bitrate: msg.videoBitrate,
          framerate: msg.fps,
          hardwareAcceleration: 'prefer-software',
        });
      }

      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer!.addAudioChunk(chunk, meta),
        error: (err) => self.postMessage({ type: 'error', message: String(err) }),
      });
      if (msg.format === 'mp4') {
        audioEncoder.configure({
          codec: 'mp4a.40.2',
          numberOfChannels: msg.audioChannels,
          sampleRate: msg.audioSampleRate,
          bitrate: 192_000,
        });
      } else {
        audioEncoder.configure({
          codec: 'opus',
          numberOfChannels: msg.audioChannels,
          sampleRate: msg.audioSampleRate,
          bitrate: 192_000,
        });
      }

      // Load images and fonts before signalling ready so frames render correctly
      await Promise.all([
        syncImageBitmaps(msg.layers),
        syncFonts(msg.layers),
      ]);
      self.postMessage({ type: 'ready' });
      break;
    }

    case 'frame': {
      if (!ctx || !videoEncoder || !canvas) break;
      renderScene(msg.audioData, msg.currentTimeSec);

      const timestampUs = Math.round((msg.frameIndex / fps) * 1_000_000);
      const durationUs  = Math.round((1 / fps) * 1_000_000);
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      const keyEvery = fps * 2;
      videoEncoder.encode(frame, { keyFrame: msg.frameIndex % keyEvery === 0 });
      frame.close();

      framesEncoded++;
      self.postMessage({ type: 'progress', framesEncoded, totalFrames });

      if (framesEncoded === totalFrames) {
        try {
          await videoEncoder.flush();
        } catch (err) {
          self.postMessage({ type: 'error', message: `Video encoder flush failed: ${err}` });
          break;
        }
        videoReady = true;
        tryFinalize();
      }
      break;
    }

    case 'preroll': {
      if (!ctx || !canvas) break;
      renderScene(msg.audioData, msg.currentTimeSec);
      break;
    }

    case 'audioPCM': {
      if (!audioEncoder) break;
      const { left, right, sampleRate, numFrames } = msg;
      const channels = 2;
      const chunkSize = audioPcmChunkSamples;

      try {
        for (let i = 0; i < numFrames; i += chunkSize) {
          const end = Math.min(i + chunkSize, numFrames);
          let frames = end - i;
          const timestampUs = Math.round((i / sampleRate) * 1_000_000);

          let data: Float32Array;
          if (exportContainer === 'mp4' && frames < chunkSize && frames > 0) {
            data = new Float32Array(chunkSize * channels);
            data.set(left.subarray(i, end), 0);
            data.set(right.subarray(i, end), chunkSize);
            frames = chunkSize;
          } else if (frames === 0) {
            continue;
          } else {
            data = new Float32Array(frames * channels);
            data.set(left.subarray(i, end), 0);
            data.set(right.subarray(i, end), frames);
          }

          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate,
            numberOfFrames: frames,
            numberOfChannels: channels,
            timestamp: timestampUs,
            data: data as BufferSource,
          });
          audioEncoder.encode(audioData);
          audioData.close();
        }

        await audioEncoder.flush();
      } catch (err) {
        self.postMessage({ type: 'error', message: `Audio encoding failed: ${err}` });
        break;
      }
      audioReady = true;
      tryFinalize();
      break;
    }
  }
};
