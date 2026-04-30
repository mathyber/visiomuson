import { getPalette } from './palettes.js';
import { effectInstances, getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';
import { renderSpectrum, type SpectrumStyle } from '@shared/spectrum/registry.js';
import type { EffectTransform } from './transform.js';
import { DEFAULT_TRANSFORM } from './transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import { buildGoogleFontCssRequestUrl, collectLayerText, getFontDef, parseWoff2Url, RENDER_FALLBACK_FONTS } from './fonts.js';
import { buildFontTextHint } from '@shared/fontTextHint.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';

const EFFECTS = effectInstances;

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
let latestCurrentTime = 0;
let timelineMode = false;
let timerId: ReturnType<typeof setTimeout> | null = null;
let workingCanvas: OffscreenCanvas | null = null;
let workingCtx: OffscreenCanvasRenderingContext2D | null = null;
let postFxCanvas: OffscreenCanvas | null = null;
let postFxCtx: OffscreenCanvasRenderingContext2D | null = null;
const pulseCropCache = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; w: number; h: number }>();
const logicalCtxCache = new WeakMap<OffscreenCanvasRenderingContext2D, { scale: number; proxy: Ctx2D }>();

const imageBitmapCache = new Map<string, ImageBitmap>();
const loadedFonts = new Set<string>();
const loadedCharsByFamily = new Map<string, Set<string>>();
const textCache = new Map<string, { canvas: OffscreenCanvas; key: string }>();
const layerPrevAudio = new Map<string, AudioData>();
let globalPrevAudio: AudioData | null = null;
let postsImageBitmaps = false;
let frameInFlight = false;
let running = false;

function getLogicalRenderCtx(ctx: OffscreenCanvasRenderingContext2D, scale: number): Ctx2D {
  if (Math.abs(scale - 1) <= 1e-6) return ctx as unknown as Ctx2D;

  const cached = logicalCtxCache.get(ctx);
  if (cached && Math.abs(cached.scale - scale) <= 1e-6) return cached.proxy;

  const scaledProperties = new Set<PropertyKey>(['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']);
  const proxy = new Proxy(ctx, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (scaledProperties.has(prop) && typeof value === 'number') {
        return value / scale;
      }
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, prop, value) {
      if (scaledProperties.has(prop) && typeof value === 'number') {
        return Reflect.set(target, prop, value * scale, target);
      }
      return Reflect.set(target, prop, value, target);
    },
  }) as unknown as Ctx2D;

  logicalCtxCache.set(ctx, { scale, proxy });
  return proxy;
}

function textCacheKey(layer: Layer, lh: number): string {
  const fontFamily = layer.fontFamily ?? 'Roboto';
  return JSON.stringify([
    layer.text, fontFamily, layer.fontSize,
    layer.fontWeight, layer.fontStyle,
    layer.textColor, layer.textDecoration,
    layer.textStrokeEnabled, layer.textStrokeColor,
    layer.textStrokeOpacity, layer.textStrokeWidth,
    layer.textAlign, loadedFonts.has(fontFamily), lh,
  ]);
}

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  // Clean up bitmaps for removed layers
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) { bmp.close(); imageBitmapCache.delete(id); }
  }
  // Load bitmaps for new image layers
  for (const layer of newLayers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) continue;
    if (imageBitmapCache.has(layer.id)) continue;
    try {
      const resp = await fetch(layer.imageDataUrl);
      const blob = await resp.blob();
      const bmp = await createImageBitmap(blob);
      imageBitmapCache.set(layer.id, bmp);
    } catch { /* skip if image fails to load */ }
  }
}

async function preloadTextCache(newLayers: Layer[]): Promise<void> {
  if (!width || !height) return;
  const lw = 1920;
  const lh = Math.round(height / (width / lw));
  await syncFonts(newLayers);
  for (const layer of newLayers) {
    if ((layer.layerType !== 'text' && layer.text === undefined) || layer.pulse) continue;
    const key = textCacheKey(layer, lh);
    const cached = textCache.get(layer.id);
    if (cached && cached.key === key) continue;
    const canvas = new OffscreenCanvas(lw, lh);
    const bCtx = canvas.getContext('2d')!;
    bCtx.imageSmoothingQuality = 'high';
    drawText(bCtx as unknown as Ctx2D, layer, lw, lh, null);
    textCache.set(layer.id, { canvas, key });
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
  const lw = 1920;
  const scale = width / lw;
  const lh = Math.round(height / scale);
  const bufferW = Math.max(1, width);
  const bufferH = Math.max(1, height);

  // Effects see a stable 1920px logical scene while the buffer follows preview size.
  if (!workingCanvas || workingCanvas.width !== bufferW || workingCanvas.height !== bufferH) {
    workingCanvas = new OffscreenCanvas(bufferW, bufferH);
    workingCtx = workingCanvas.getContext('2d')!;
    workingCtx.imageSmoothingQuality = 'high';
  }
  const wCtx = workingCtx!;
  if (!postFxCanvas || postFxCanvas.width !== bufferW || postFxCanvas.height !== bufferH) {
    postFxCanvas = new OffscreenCanvas(bufferW, bufferH);
    postFxCtx = postFxCanvas.getContext('2d')!;
    postFxCtx.imageSmoothingQuality = 'high';
  }
  const fxCtx = postFxCtx!;

  // 1. Render background trail + all layers into working canvas (per-layer transforms only)
  wCtx.setTransform(1, 0, 0, 1, 0, 0);
  wCtx.fillStyle = toRgba(backgroundColor, bgAlpha);
  wCtx.fillRect(0, 0, bufferW, bufferH);
  const globalAudioData = latestAudioData
    ? applyAudioSettings(latestAudioData, globalSensitivity, globalSmoothing, globalPrevAudio ?? undefined)
    : null;
  globalPrevAudio = globalAudioData;
  for (const layer of layers) {
    if (layer.visible === false || layer.opacity === 0) continue;
    if (timelineMode) {
      if (layer.startTime != null && latestCurrentTime < layer.startTime) continue;
      if (layer.endTime   != null && latestCurrentTime >= layer.endTime)  continue;
    }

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
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, bufferW, bufferH);
    }

    targetCtx.save();
    targetCtx.scale(scale, scale);
    const renderCtx = getLogicalRenderCtx(targetCtx, scale);
    if (!postFxFilter) {
      targetCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      targetCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    }
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    applyTransform(renderCtx, layerTransform, lw, lh);

    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
    const needsPulseCrop = !!(layer.pulse && hasCrop && (layer.layerType === 'image' || layer.layerType === 'text' || layer.text !== undefined));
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
      const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, true);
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
          const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, lw, lh, layer.fit);
          cCtx.drawImage(bmp, dx, dy, dw, dh);
        }
      } else {
        const key = textCacheKey(layer, lh);
        const cached = textCache.get(layer.id);
        let bitmap: OffscreenCanvas;
        if (cached && cached.key === key) {
          bitmap = cached.canvas;
        } else {
          bitmap = new OffscreenCanvas(lw, lh);
          const bCtx = bitmap.getContext('2d')!;
          bCtx.imageSmoothingQuality = 'high';
          drawText(bCtx as unknown as Ctx2D, layer, lw, lh, null);
          textCache.set(layer.id, { canvas: bitmap, key });
        }
        cCtx.drawImage(bitmap, 0, 0);
      }
      cCtx.restore();

      const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, layer.pulse);
      if (pulseScale !== 1) {
        targetCtx.translate(lw / 2, lh / 2);
        targetCtx.scale(pulseScale, pulseScale);
        targetCtx.translate(-lw / 2, -lh / 2);
      }
      targetCtx.drawImage(entry.canvas, cl * lw, ct * lh);
    } else if (layer.layerType === 'spectrum' && layerAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      renderSpectrum(
        renderCtx,
        layerAudioData,
        lw,
        lh,
        palette,
        (layer.spectrumStyle ?? 'bars') as SpectrumStyle,
        layer.spectrumCommon,
        layer.spectrumParams,
      );
    } else if (layer.layerType === 'shape') {
      drawShape(renderCtx, layer, lw, lh, layerAudioData);
    } else if (layer.layerType === 'image') {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        const pulseScale = computePulseScale(layerAudioData, layer.pulseIntensity ?? 0.3, layer.pulse);
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, lw, lh, layer.fit);
        if (pulseScale !== 1) {
          targetCtx.translate(lw / 2, lh / 2);
          targetCtx.scale(pulseScale, pulseScale);
          targetCtx.translate(-lw / 2, -lh / 2);
        }
        targetCtx.drawImage(bmp, dx, dy, dw, dh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      if (layer.pulse) {
        drawText(renderCtx, layer, lw, lh, layerAudioData);
      } else {
        const key = textCacheKey(layer, lh);
        const cached = textCache.get(layer.id);
        let bitmap: OffscreenCanvas;
        if (cached && cached.key === key) {
          bitmap = cached.canvas;
        } else {
          bitmap = new OffscreenCanvas(lw, lh);
          const bCtx = bitmap.getContext('2d')!;
          bCtx.imageSmoothingQuality = 'high';
          drawText(bCtx as unknown as Ctx2D, layer, lw, lh, null);
          textCache.set(layer.id, { canvas: bitmap, key });
        }
        targetCtx.drawImage(bitmap, 0, 0);
      }
    } else if (layerAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      const effectName = (layer.effect ?? 'waveform') as EffectName;
      const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
      const tunedData = applySpectrumCommonSettings(
        layerAudioData,
        { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
      );
      EFFECTS[effectName]?.draw(renderCtx, tunedData, lw, lh, palette, effectParams);
    }

    targetCtx.restore();

    if (postFxFilter) {
      wCtx.save();
      wCtx.setTransform(1, 0, 0, 1, 0, 0);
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
  ctx.drawImage(workingCanvas, 0, 0, lw, lh);
  ctx.restore();

  if (postsImageBitmaps && offscreenCanvas && !frameInFlight) {
    const bitmap = offscreenCanvas.transferToImageBitmap();
    frameInFlight = true;
    (self as unknown as { postMessage: (message: unknown, transfer: Transferable[]) => void })
      .postMessage({ type: 'frame', bitmap }, [bitmap]);
  }
}

function startLoop(): void {
  stopLoop();
  running = true;
  function loop() {
    if (!running) return;
    renderFrame();
    timerId = setTimeout(loop, frameMs) as unknown as ReturnType<typeof setTimeout>;
  }
  loop();
}

function stopLoop(): void {
  running = false;
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

type WorkerMsg =
  // canvas present → recording mode: render directly into the transferred OffscreenCanvas
  // canvas absent  → preview mode:   render into an internal OffscreenCanvas and post ImageBitmaps back
  | { type: 'init'; canvas?: OffscreenCanvas; width: number; height: number; fps: number; layers: Layer[]; transform: EffectTransform; backgroundColor: string; sensitivity?: number; smoothing?: number; timelineMode?: boolean; running?: boolean }
  | { type: 'audioData'; data: AudioData; currentTime?: number }
  | { type: 'setAudioSettings'; sensitivity: number; smoothing: number }
  | { type: 'setLayers'; layers: Layer[] }
  | { type: 'setTransform'; transform: EffectTransform }
  | { type: 'setBackground'; backgroundColor: string }
  | { type: 'setTimelineMode'; timelineMode: boolean }
  | { type: 'setRunning'; running: boolean }
  | { type: 'resize'; width: number; height: number }
  | { type: 'frameAck' }
  | { type: 'stop' };

self.onmessage = (e: MessageEvent<WorkerMsg>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init':
      width = msg.width;
      height = msg.height;
      frameMs = 1000 / msg.fps;
      bgAlpha = trailAlpha(msg.fps);
      postsImageBitmaps = !msg.canvas;
      frameInFlight = false;
      offscreenCanvas = msg.canvas ?? new OffscreenCanvas(width, height);
      ctx = offscreenCanvas.getContext('2d');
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
      if (msg.running) startLoop();
      else stopLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      latestAudioData.deltaTime = frameMs / 1000;
      if (msg.currentTime !== undefined) latestCurrentTime = msg.currentTime;
      break;
    case 'setAudioSettings':
      globalSensitivity = msg.sensitivity;
      globalSmoothing = msg.smoothing;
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
    case 'setRunning':
      if (msg.running) startLoop();
      else stopLoop();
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
      frameInFlight = false;
      break;
    case 'frameAck':
      frameInFlight = false;
      break;
    case 'stop':
      stopLoop();
      ctx = null;
      offscreenCanvas = null;
      postsImageBitmaps = false;
      frameInFlight = false;
      postFxCanvas = null;
      postFxCtx = null;
      for (const bmp of imageBitmapCache.values()) bmp.close();
      imageBitmapCache.clear();
      textCache.clear();
      pulseCropCache.clear();
      break;
  }
};
