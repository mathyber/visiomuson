import { getPalette } from './palettes.js';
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
import type { EffectTransform } from './transform.js';
import { DEFAULT_TRANSFORM } from './transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import { buildGoogleFontCssRequestUrl, collectLayerText, getFontDef, parseWoff2Url, RENDER_FALLBACK_FONTS, resolveCustomFontUrl } from './fonts.js';
import { buildFontTextHint } from '@shared/fontTextHint.js';
import { type GifFrameData, decodeGifFrames, gifFrameAtTime, closeGifFrames } from './gifUtils.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyLayerTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale, resolveTextFrame, resolveTextLineHeight, applyImageShapeClip, isImageClipMaskActive, computeImageClipPanPixelShift, isLayerWarpActive, drawWarpedCanvas, isLayerActiveAtTime, resolveActiveSubtitleCueText } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';

const statefulEffectCache = new Map<string, BaseEffect>();
const statefulSpectrumCache = new Map<string, BaseSpectrumRenderer>();

let offscreenCanvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let width = 0;
let height = 0;
let frameMs = 1000 / 30;
let bgAlpha = trailAlpha(30);
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let backgroundColor = '#0a0a0f';
let latestAudioData: AudioData | null = null;
let globalSensitivity = DEFAULT_AUDIO_SENSITIVITY;
let globalSmoothing = DEFAULT_AUDIO_SMOOTHING;
let globalCrossingDetectors: CrossingConfig[] = [];
let latestCurrentTime = 0;
let timelineMode = false;
let timerId: ReturnType<typeof setTimeout> | null = null;
let workingCanvas: OffscreenCanvas | null = null;
let workingCtx: OffscreenCanvasRenderingContext2D | null = null;
let postFxCanvas: OffscreenCanvas | null = null;
let postFxCtx: OffscreenCanvasRenderingContext2D | null = null;
let warpCanvas: OffscreenCanvas | null = null;
let warpCtx: OffscreenCanvasRenderingContext2D | null = null;
const pulseCropCache = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; w: number; h: number }>();

const imageBitmapCache = new Map<string, ImageBitmap>();
const gifFrameCache = new Map<string, GifFrameData>();
const imageLoadedUrlById = new Map<string, string>();
const loadedFonts = new Set<string>();
const loadedCharsByFamily = new Map<string, Set<string>>();
const textCache = new Map<string, { canvas: OffscreenCanvas; key: string }>();
const layerPrevAudio = new Map<string, AudioData>();
let globalPrevAudio: AudioData | null = null;

function textCacheKey(layer: Layer, lh: number): string {
  const fontFamily = layer.fontFamily ?? 'Roboto';
  return JSON.stringify([
    layer.text, fontFamily, layer.fontSize,
    layer.fontWeight, layer.fontStyle,
    layer.textColor, layer.textDecoration,
    layer.textStrokeEnabled, layer.textStrokeColor,
    layer.textStrokeOpacity, layer.textStrokeWidth,
    layer.textAlign, resolveTextLineHeight(layer), resolveTextFrame(layer.textFrame), lh,
  ]);
}

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  // Clean up bitmaps for removed layers
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) {
      bmp.close();
      imageBitmapCache.delete(id);
      imageLoadedUrlById.delete(id);
    }
  }
  for (const [id, gif] of gifFrameCache) {
    if (!activeIds.has(id)) {
      closeGifFrames(gif);
      gifFrameCache.delete(id);
    }
  }
  for (const layer of newLayers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) { bmp.close(); imageBitmapCache.delete(layer.id); }
      const gif = gifFrameCache.get(layer.id);
      if (gif) { closeGifFrames(gif); gifFrameCache.delete(layer.id); }
      imageLoadedUrlById.delete(layer.id);
      continue;
    }
    const alreadyLoaded = imageLoadedUrlById.get(layer.id) === layer.imageDataUrl
      && (layer.isAnimatedGif ? gifFrameCache.has(layer.id) : imageBitmapCache.has(layer.id));
    if (alreadyLoaded) continue;

    // Evict stale cache entries when the URL changes.
    const oldBmp = imageBitmapCache.get(layer.id);
    if (oldBmp) { oldBmp.close(); imageBitmapCache.delete(layer.id); }
    const oldGif = gifFrameCache.get(layer.id);
    if (oldGif) { closeGifFrames(oldGif); gifFrameCache.delete(layer.id); }

    try {
      const resp = await fetch(layer.imageDataUrl);
      const blob = await resp.blob();
      if (layer.isAnimatedGif) {
        const gifData = await decodeGifFrames(blob);
        if (gifData) {
          gifFrameCache.set(layer.id, gifData);
          imageLoadedUrlById.set(layer.id, layer.imageDataUrl);
          continue;
        }
        // ImageDecoder unavailable or single-frame GIF — fall through to static bitmap.
      }
      const bmp = await createImageBitmap(blob);
      imageBitmapCache.set(layer.id, bmp);
      imageLoadedUrlById.set(layer.id, layer.imageDataUrl);
    } catch { /* skip if image fails to load */ }
  }
}

async function preloadTextCache(newLayers: Layer[]): Promise<void> {
  if (!width || !height) return;
  const lw = 1920;
  const lh = Math.round(height / (width / lw));
  await syncFonts(newLayers);
  try {
    await (self as unknown as { fonts?: FontFaceSet }).fonts?.ready;
  } catch {
    /* ignore */
  }
  for (const layer of newLayers) {
    if (layer.layerType === 'text' || layer.layerType === 'subtitles' || layer.text !== undefined) {
      textCache.delete(layer.id);
    }
  }
  for (const layer of newLayers) {
    if ((layer.layerType !== 'text' && layer.layerType !== 'subtitles' && layer.text === undefined) || layer.pulse) continue;
    const renderLayer = layer.layerType === 'subtitles'
      ? { ...layer, text: resolveActiveSubtitleCueText(layer, latestCurrentTime) ?? '' }
      : layer;
    const key = textCacheKey(renderLayer, lh);
    const cached = textCache.get(layer.id);
    if (cached && cached.key === key) continue;
    const canvas = new OffscreenCanvas(lw, lh);
    const bCtx = canvas.getContext('2d')!;
    bCtx.imageSmoothingQuality = 'high';
    drawText(bCtx as unknown as Ctx2D, renderLayer, lw, lh, null);
    textCache.set(layer.id, { canvas, key });
  }
}

async function syncFonts(newLayers: Layer[]): Promise<void> {
  const textHint = buildFontTextHint(collectLayerText(newLayers));
  const families = new Set<string>(RENDER_FALLBACK_FONTS);
  for (const layer of newLayers) {
    if ((layer.layerType === 'text' || layer.layerType === 'subtitles') && layer.fontFamily) families.add(layer.fontFamily);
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
      const customUrl = await resolveCustomFontUrl(family);
      if (!customUrl) {
        loadedFonts.add(family);
        markCharsLoaded(family);
        continue;
      }
      try {
        const face = new FontFace(family, `url(${customUrl})`);
        await face.load();
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
        loadedFonts.add(family);
        markCharsLoaded(family);
      } catch {
        loadedFonts.add(family);
        markCharsLoaded(family);
      }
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
        // WorkerGlobalScope.fonts is available in modern browsers
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      }
      loadedFonts.add(family);
      markCharsLoaded(family);
    } catch {
      loadedFonts.add(family); // mark as attempted, use fallback
      markCharsLoaded(family);
    }
  }
}

function renderFrame(): void {
  if (!ctx) return;
  const scale = width / 1920;
  const lw = 1920;
  const lh = Math.round(height / scale);

  // Ensure working canvas matches current logical dimensions.
  if (!workingCanvas || workingCanvas.width !== lw || workingCanvas.height !== lh) {
    workingCanvas = new OffscreenCanvas(lw, lh);
    workingCtx = workingCanvas.getContext('2d')!;
    workingCtx.imageSmoothingQuality = 'high';
  }
  const wCtx = workingCtx!;
  if (!postFxCanvas || postFxCanvas.width !== lw || postFxCanvas.height !== lh) {
    postFxCanvas = new OffscreenCanvas(lw, lh);
    postFxCtx = postFxCanvas.getContext('2d')!;
    postFxCtx.imageSmoothingQuality = 'high';
  }
  const fxCtx = postFxCtx!;
  if (!warpCanvas || warpCanvas.width !== lw || warpCanvas.height !== lh) {
    warpCanvas = new OffscreenCanvas(lw, lh);
    warpCtx = warpCanvas.getContext('2d')!;
    warpCtx.imageSmoothingQuality = 'high';
  }
  const wrpCtx = warpCtx!;

  pruneStatefulEffectCache(statefulEffectCache, layers);
  pruneStatefulSpectrumCache(statefulSpectrumCache, layers);

  // 1. Render background trail + all layers into working canvas (per-layer transforms only)
  wCtx.fillStyle = toRgba(backgroundColor, bgAlpha);
  wCtx.fillRect(0, 0, lw, lh);
  const globalAudioData = latestAudioData
    ? applyAudioSettings(latestAudioData, globalSensitivity, globalSmoothing, globalPrevAudio ?? undefined)
    : null;
  globalPrevAudio = globalAudioData;
  for (const layer of layers) {
    if (layer.visible === false || layer.opacity === 0) continue;
    if (timelineMode && !isLayerActiveAtTime(layer, latestCurrentTime)) continue;

    // Apply per-layer sensitivity and smoothing overrides
    let layerAudioData = globalAudioData;
    if (latestAudioData && hasDistinctLayerAudioSettings(layer, globalSensitivity, globalSmoothing)) {
      layerAudioData = applyAudioSettings(
        latestAudioData,
        layer.layerSensitivity ?? globalSensitivity,
        layer.layerSmoothing ?? globalSmoothing,
        layerPrevAudio.get(layer.id),
      );
      layerPrevAudio.set(layer.id, layerAudioData);
    } else {
      layerPrevAudio.delete(layer.id);
    }
    const postFxFilter = buildLayerPostFxFilter(layer);
    const targetCtx = postFxFilter ? fxCtx : wCtx;
    if (postFxFilter) {
      targetCtx.clearRect(0, 0, lw, lh);
    }
    const warpActive = isLayerWarpActive(layer.warp);
    const renderCtx = warpActive ? wrpCtx : targetCtx;
    if (warpActive) {
      renderCtx.clearRect(0, 0, lw, lh);
    }

    renderCtx.save();
    if (!warpActive && !postFxFilter) {
      renderCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      renderCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    }
    if (!warpActive) {
      applyLayerTransform(renderCtx as unknown as Ctx2D, layer, lw, lh, latestCurrentTime);
    }

    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
    const pulseAfterWarp = !!(warpActive && layer.pulse && layer.layerType === 'image');
    const pulseNeedsPrecomposite =
      layer.layerType === 'image'
        ? hasCrop || isImageClipMaskActive(layer)
        : hasCrop;
    const needsPulseCrop = !!(
      layer.pulse
      && !pulseAfterWarp
      && pulseNeedsPrecomposite
      && (layer.layerType === 'image' || layer.layerType === 'text' || layer.layerType === 'subtitles' || layer.text !== undefined)
    );
    const usesBuiltinPulse =
      layer.layerType === 'image'
      || layer.layerType === 'text'
      || layer.layerType === 'subtitles'
      || layer.text !== undefined
      || layer.layerType === 'shape';
    const applyGenericPulse = !!(layer.pulse && !pulseAfterWarp && !needsPulseCrop && !usesBuiltinPulse);
    const textRenderLayer: Layer = layer.layerType === 'subtitles'
      ? { ...layer, text: resolveActiveSubtitleCueText(layer, latestCurrentTime) ?? '' }
      : layer;

    if (hasCrop && !needsPulseCrop) {
      renderCtx.beginPath();
      renderCtx.rect(cl * lw, ct * lh, (1 - cl - cr) * lw, (1 - ct - cb) * lh);
      renderCtx.clip();
    }
    if (applyGenericPulse) {
      const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, true);
      if (pulseScale !== 1) {
        renderCtx.translate(lw / 2, lh / 2);
        renderCtx.scale(pulseScale, pulseScale);
        renderCtx.translate(-lw / 2, -lh / 2);
      }
    }

    if (needsPulseCrop) {
      const cropW = Math.max(1, Math.round((1 - cl - cr) * lw));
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
      cCtx.translate(-cl * lw, -ct * lh);

      if (layer.layerType === 'image') {
        const bmp = imageBitmapCache.get(layer.id);
        if (bmp) {
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(
              cCtx as unknown as Ctx2D,
              layer,
              lw,
              lh,
              layerAudioData,
              lw / 2 - cl * lw,
              lh / 2 - ct * lh,
            );
          }
          const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, lw, lh, layer.fit);
          const { px, py } = computeImageClipPanPixelShift(layer, lw, lh, dx, dy, dw, dh);
          cCtx.drawImage(bmp, dx + px, dy + py, dw, dh);
        }
      } else {
        const key = textCacheKey(textRenderLayer, lh);
        const cached = textCache.get(layer.id);
        let bitmap: OffscreenCanvas;
        if (cached && cached.key === key) {
          bitmap = cached.canvas;
        } else {
          bitmap = new OffscreenCanvas(lw, lh);
          const bCtx = bitmap.getContext('2d')!;
          bCtx.imageSmoothingQuality = 'high';
          drawText(bCtx as unknown as Ctx2D, textRenderLayer, lw, lh, null);
          textCache.set(layer.id, { canvas: bitmap, key });
        }
        cCtx.drawImage(bitmap, 0, 0);
      }
      cCtx.restore();

      const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, layer.pulse);
      if (pulseScale !== 1) {
        renderCtx.translate(lw / 2, lh / 2);
        renderCtx.scale(pulseScale, pulseScale);
        renderCtx.translate(-lw / 2, -lh / 2);
      }
      renderCtx.drawImage(entry.canvas, cl * lw, ct * lh);
    } else if (layer.layerType === 'spectrum' && layerAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      renderSpectrum(
        renderCtx as unknown as Ctx2D,
        layerAudioData,
        lw,
        lh,
        palette,
        (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
        layer.spectrumCommon,
        { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [] },
        { cache: statefulSpectrumCache, layerId: layer.id },
        globalCrossingDetectors,
      );
    } else if (layer.layerType === 'shape') {
      drawShape(renderCtx as unknown as Ctx2D, layer, lw, lh, layerAudioData);
    } else if (layer.layerType === 'image') {
      const gifData = gifFrameCache.get(layer.id);
      const bmp = gifData
        ? gifFrameAtTime(gifData, latestCurrentTime * 1000)
        : imageBitmapCache.get(layer.id);
      if (bmp) {
        if (isImageClipMaskActive(layer)) {
          applyImageShapeClip(renderCtx as unknown as Ctx2D, layer, lw, lh, layerAudioData);
        }
        const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, pulseAfterWarp ? false : layer.pulse);
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, lw, lh, layer.fit);
        const { px, py } = computeImageClipPanPixelShift(layer, lw, lh, dx, dy, dw, dh);
        if (pulseScale !== 1) {
          renderCtx.translate(lw / 2, lh / 2);
          renderCtx.scale(pulseScale, pulseScale);
          renderCtx.translate(-lw / 2, -lh / 2);
        }
        renderCtx.drawImage(bmp, dx + px, dy + py, dw, dh);
      }
    } else if (layer.layerType === 'text' || layer.layerType === 'subtitles' || layer.text !== undefined) {
      if (layer.pulse) {
        drawText(renderCtx as unknown as Ctx2D, textRenderLayer, lw, lh, layerAudioData);
      } else {
        const key = textCacheKey(textRenderLayer, lh);
        const cached = textCache.get(layer.id);
        let bitmap: OffscreenCanvas;
        if (cached && cached.key === key) {
          bitmap = cached.canvas;
        } else {
          bitmap = new OffscreenCanvas(lw, lh);
          const bCtx = bitmap.getContext('2d')!;
          bCtx.imageSmoothingQuality = 'high';
          drawText(bCtx as unknown as Ctx2D, textRenderLayer, lw, lh, null);
          textCache.set(layer.id, { canvas: bitmap, key });
        }
        renderCtx.drawImage(bitmap, 0, 0);
      }
    } else if (layerAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      const effectName = (layer.effect ?? 'waveform') as EffectName;
      const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams, crossingSources: layer.crossingSources ?? [] };
      const tunedData = applySpectrumCommonSettings(
        layerAudioData,
        { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
      );
      resolveEffectInstanceForDraw(statefulEffectCache, layer.id, effectName).draw(
        renderCtx as unknown as Ctx2D,
        tunedData,
        lw,
        lh,
        palette,
        effectParams,
      );
    }

    renderCtx.restore();

    if (warpActive) {
      targetCtx.save();
      if (!postFxFilter) {
        targetCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        targetCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      }
      applyLayerTransform(targetCtx as unknown as Ctx2D, layer, lw, lh, latestCurrentTime);
      if (pulseAfterWarp) {
        const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, true);
        if (pulseScale !== 1) {
          targetCtx.translate(lw / 2, lh / 2);
          targetCtx.scale(pulseScale, pulseScale);
          targetCtx.translate(-lw / 2, -lh / 2);
        }
      }
      drawWarpedCanvas(targetCtx as unknown as Ctx2D, warpCanvas!, layer.warp, lw, lh);
      targetCtx.restore();
    }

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
  ctx.clearRect(0, 0, lw, lh);
  applyTransform(ctx as unknown as Ctx2D, globalTransform, lw, lh);
  ctx.drawImage(workingCanvas, 0, 0);
  ctx.restore();
}

function startLoop(): void {
  function loop() {
    renderFrame();
    timerId = setTimeout(loop, frameMs) as unknown as ReturnType<typeof setTimeout>;
  }
  loop();
}

type WorkerMsg =
  // canvas present → recording mode: render directly into the transferred OffscreenCanvas
  // canvas absent  → preview mode:   render into an internal OffscreenCanvas and post ImageBitmaps back
  | { type: 'init'; canvas?: OffscreenCanvas; width: number; height: number; fps: number; layers: Layer[]; transform: EffectTransform; backgroundColor: string; sensitivity?: number; smoothing?: number; timelineMode?: boolean }
  | { type: 'audioData'; data: AudioData; currentTime?: number }
  | { type: 'setAudioSettings'; sensitivity: number; smoothing: number; crossingDetectors?: CrossingConfig[] }
  | { type: 'setLayers'; layers: Layer[] }
  | { type: 'setTransform'; transform: EffectTransform }
  | { type: 'setBackground'; backgroundColor: string }
  | { type: 'setTimelineMode'; timelineMode: boolean }
  | { type: 'resize'; width: number; height: number }
  | { type: 'stop' };

self.onmessage = (e: MessageEvent<WorkerMsg>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init':
      width = msg.width;
      height = msg.height;
      frameMs = 1000 / msg.fps;
      bgAlpha = trailAlpha(msg.fps);
      offscreenCanvas = msg.canvas ?? null;
      ctx = msg.canvas ? msg.canvas.getContext('2d') : null;
      if (ctx) ctx.imageSmoothingQuality = 'high';
      layers = msg.layers;
      globalTransform = msg.transform;
      backgroundColor = msg.backgroundColor;
      globalSensitivity = msg.sensitivity ?? DEFAULT_AUDIO_SENSITIVITY;
      globalSmoothing = msg.smoothing ?? DEFAULT_AUDIO_SMOOTHING;
      globalPrevAudio = null;
      layerPrevAudio.clear();
      timelineMode = msg.timelineMode ?? false;
      postFxCanvas = null;
      postFxCtx = null;
      syncImageBitmaps(msg.layers).catch(() => {});
      preloadTextCache(msg.layers).catch(() => {});
      startLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      latestAudioData.deltaTime = frameMs / 1000;
      if (msg.currentTime !== undefined) latestCurrentTime = msg.currentTime;
      break;
    case 'setAudioSettings':
      globalSensitivity = msg.sensitivity;
      globalSmoothing = msg.smoothing;
      if (msg.crossingDetectors !== undefined) globalCrossingDetectors = msg.crossingDetectors;
      globalPrevAudio = null;
      layerPrevAudio.clear();
      break;
    case 'setLayers': {
      layers = msg.layers;
      syncImageBitmaps(msg.layers).catch(() => {});
      preloadTextCache(msg.layers).catch(() => {});
      // Remove cached text canvases for layers that no longer exist
      const activeIds = new Set(msg.layers.map((l: Layer) => l.id));
      for (const id of textCache.keys()) {
        if (!activeIds.has(id)) textCache.delete(id);
      }
      for (const id of pulseCropCache.keys()) {
        if (!activeIds.has(id)) pulseCropCache.delete(id);
      }
      for (const id of layerPrevAudio.keys()) {
        if (!activeIds.has(id)) layerPrevAudio.delete(id);
      }
      break;
    }
    case 'setTransform':
      globalTransform = msg.transform;
      break;
    case 'setBackground':
      backgroundColor = msg.backgroundColor;
      break;
    case 'setTimelineMode':
      timelineMode = msg.timelineMode;
      break;
    case 'resize':
      width = msg.width;
      height = msg.height;
      workingCanvas = null;
      workingCtx = null;
      postFxCanvas = null;
      postFxCtx = null;
      pulseCropCache.clear();
      if (offscreenCanvas) {
        offscreenCanvas.width  = msg.width;
        offscreenCanvas.height = msg.height;
      }
      textCache.clear();
      break;
    case 'stop':
      if (timerId !== null) { clearTimeout(timerId); timerId = null; }
      ctx = null;
      postFxCanvas = null;
      postFxCtx = null;
      for (const bmp of imageBitmapCache.values()) bmp.close();
      imageBitmapCache.clear();
      textCache.clear();
      pulseCropCache.clear();
      break;
  }
};
