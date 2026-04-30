import type { AudioData } from '../audio/types.js';
import { getPalette } from './palettes.js';
import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './transform.js';
import { ensureFont } from './fontLoader.js';
import { collectLayerText, RENDER_FALLBACK_FONTS } from './fonts.js';
import { effectInstances, getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';
import { renderSpectrum, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';

const EFFECTS = effectInstances;

export class VisualizerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private layers: Layer[] = [];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;
  private globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
  private backgroundColor = '#0a0a0f';
  private workingCanvas: OffscreenCanvas | null = null;
  private workingCtx: OffscreenCanvasRenderingContext2D | null = null;
  private postFxCanvas: OffscreenCanvas | null = null;
  private postFxCtx: OffscreenCanvasRenderingContext2D | null = null;
  private fixedSize: { width: number; height: number } | null = null;
  private imageCache = new Map<string, HTMLImageElement>();
  private textCache = new Map<string, { canvas: OffscreenCanvas; key: string }>();
  private pulseCropCache = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; w: number; h: number }>();
  private logicalCtxCache = new WeakMap<OffscreenCanvasRenderingContext2D, { scale: number; proxy: Ctx2D }>();
  private lastFrameTime = 0;
  private previewWidth = 1280;
  private preloadPromise: Promise<void> | null = null;
  // Per-layer previous AudioData for layer-specific smoothing
  private layerPrevAudio = new Map<string, AudioData>();
  private globalPrevAudio: AudioData | null = null;
  private globalSensitivity = DEFAULT_AUDIO_SENSITIVITY;
  private globalSmoothing = DEFAULT_AUDIO_SMOOTHING;
  private timelineMode = false;
  private currentTimeSec = 0;
  private realtime = true;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;
    this.ctx.imageSmoothingQuality = 'high';
    // Detached canvas (no parent) = offscreen recording — use dpr=1, fixed dimensions
    this.dpr = canvas.parentElement ? (window.devicePixelRatio || 1) : 1;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.handleResize();
  }

  setTimelineMode(enabled: boolean): void {
    this.timelineMode = enabled;
    this.requestRender();
  }
  setCurrentTime(t: number): void {
    this.currentTimeSec = t;
    if (!this.realtime) this.requestRender();
  }

  setLayers(layers: Layer[]): void {
    this.layers = layers;

    const activeIds = new Set(layers.map(l => l.id));
    for (const id of this.imageCache.keys()) {
      if (!activeIds.has(id)) this.imageCache.delete(id);
    }
    for (const id of this.textCache.keys()) {
      if (!activeIds.has(id)) this.textCache.delete(id);
    }
    for (const id of this.pulseCropCache.keys()) {
      if (!activeIds.has(id)) this.pulseCropCache.delete(id);
    }
    for (const id of this.layerPrevAudio.keys()) {
      if (!activeIds.has(id)) this.layerPrevAudio.delete(id);
    }
    for (const layer of layers) {
      if (layer.layerType === 'image' && layer.imageDataUrl && !this.imageCache.has(layer.id)) {
        const img = new Image();
        img.src = layer.imageDataUrl;
        this.imageCache.set(layer.id, img);
      }
    }
    this.preloadPromise = this.runPreload(layers);
    this.requestRender();
  }

  /** Resolves when fonts are loaded, images decoded, and text caches pre-rendered. */
  waitForPreload(): Promise<void> {
    return this.preloadPromise ?? Promise.resolve();
  }

  private async runPreload(layers: Layer[]): Promise<void> {
    const lw = 1920;
    const lh = this.canvas.width > 0
      ? Math.round(this.canvas.height / (this.canvas.width / lw))
      : 1080;

    const tasks: Promise<void>[] = [];
    const textHint = collectLayerText(layers);
    const families = new Set<string>(RENDER_FALLBACK_FONTS);

    for (const layer of layers) {
      if (layer.layerType === 'image') {
        const img = this.imageCache.get(layer.id);
        if (img) tasks.push(img.decode().catch(() => {}));
      }
      if (layer.layerType === 'text' && layer.fontFamily) {
        families.add(layer.fontFamily);
      }
    }

    for (const family of families) {
      tasks.push(ensureFont(family, textHint).catch(() => {}));
    }

    await Promise.all(tasks);

    for (const layer of layers) {
      if (layer.layerType !== 'text') continue;
      if (layer.pulse) continue;
      // Pre-render text into OffscreenCanvas while fonts are guaranteed ready.
      // fontReady=true will be baked into the cache key, so the first RAF
      // frame hits the cache instead of re-rendering.
      this.getOrRenderTextLayer(layer, lw, lh);
    }
  }

  setTransform(t: Partial<EffectTransform>): void {
    this.globalTransform = { ...this.globalTransform, ...t };
    this.requestRender();
  }

  setBackgroundColor(color: string): void {
    this.backgroundColor = color;
    this.requestRender();
  }

  setAudioDataSource(getter: () => AudioData | null): void {
    this.getAudioData = getter;
  }

  setAudioSettings(sensitivity: number, smoothing: number): void {
    this.globalSensitivity = sensitivity;
    this.globalSmoothing = smoothing;
    this.globalPrevAudio = null;
    this.layerPrevAudio.clear();
    this.requestRender();
  }

  setPreviewWidth(lw: number): void {
    this.previewWidth = lw;
    this.handleResize();
  }

  setFixedSize(size: { width: number; height: number } | null): void {
    this.fixedSize = size;
    this.handleResize();
  }

  start(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setRealtime(enabled: boolean): void {
    if (this.realtime === enabled) return;
    this.realtime = enabled;
    if (enabled) {
      this.start();
      return;
    }
    this.stop();
    this.requestRender();
  }

  private requestRender(): void {
    if (this.realtime) return;
    this.drawFrame(performance.now());
  }

  get logicalWidth(): number {
    return this.canvas.width / this.dpr;
  }

  get logicalHeight(): number {
    return this.canvas.height / this.dpr;
  }

  private textCacheKey(layer: Layer, lh: number): string {
    const fontFamily = layer.fontFamily ?? 'Roboto';
    const fontSize = Math.round((layer.fontSize ?? 64) * (lh / 1080));
    const fontReady = document.fonts.check(`${fontSize}px "${fontFamily}"`);
    return JSON.stringify([
      layer.text, fontFamily, fontSize,
      layer.fontWeight, layer.fontStyle,
      layer.textColor, layer.textDecoration,
      layer.textStrokeEnabled, layer.textStrokeColor,
      layer.textStrokeOpacity, layer.textStrokeWidth,
      layer.textAlign, fontReady, lh,
    ]);
  }

  private getOrRenderTextLayer(layer: Layer, lw: number, lh: number): OffscreenCanvas {
    const key = this.textCacheKey(layer, lh);
    const cached = this.textCache.get(layer.id);
    if (cached && cached.key === key) return cached.canvas;

    const offscreen = new OffscreenCanvas(lw, lh);
    const ctx = offscreen.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    drawText(ctx as unknown as Ctx2D, layer, lw, lh, null);
    this.textCache.set(layer.id, { canvas: offscreen, key });
    return offscreen;
  }

  private getLogicalRenderCtx(ctx: OffscreenCanvasRenderingContext2D, scale: number): Ctx2D {
    if (Math.abs(scale - 1) <= 1e-6) return ctx as unknown as Ctx2D;

    const cached = this.logicalCtxCache.get(ctx);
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

    this.logicalCtxCache.set(ctx, { scale, proxy });
    return proxy;
  }

  private loop = (timestamp: number): void => {
    if (!this.realtime) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    this.drawFrame(timestamp);
  }

  private drawFrame(timestamp: number): void {

    // Cap preview at 30 fps — halves render work vs 60 fps monitor
    if (timestamp - this.lastFrameTime < 1000 / 30) return;
    this.lastFrameTime = timestamp;

    // Effects always see a 1920px logical scene, so composition stays stable.
    // The actual offscreen buffer follows the preview canvas size; drawing is
    // scaled into logical coordinates to reduce pixel work without moving layers.
    const LW = 1920;
    const renderScale = this.canvas.width / LW;
    const lh = Math.round(this.canvas.height / renderScale);
    const bufferW = Math.max(1, this.canvas.width);
    const bufferH = Math.max(1, this.canvas.height);

    // Ensure working canvas exists and matches current logical dimensions.
    // The working canvas accumulates the trail; layers are drawn here WITHOUT
    // the global transform so that all layers composite identically.
    if (!this.workingCanvas || this.workingCanvas.width !== bufferW || this.workingCanvas.height !== bufferH) {
      this.workingCanvas = new OffscreenCanvas(bufferW, bufferH);
      this.workingCtx = this.workingCanvas.getContext('2d')!;
      this.workingCtx.imageSmoothingQuality = 'high';
    }
    const wCtx = this.workingCtx!;
    if (!this.postFxCanvas || this.postFxCanvas.width !== bufferW || this.postFxCanvas.height !== bufferH) {
      this.postFxCanvas = new OffscreenCanvas(bufferW, bufferH);
      this.postFxCtx = this.postFxCanvas.getContext('2d')!;
      this.postFxCtx.imageSmoothingQuality = 'high';
    }
    const postFxCtx = this.postFxCtx!;

    // 1. Render background trail + all layers into working canvas (per-layer transforms only)
    wCtx.setTransform(1, 0, 0, 1, 0, 0);
    wCtx.fillStyle = toRgba(this.backgroundColor, trailAlpha(30));
    wCtx.fillRect(0, 0, bufferW, bufferH);

    const rawData = this.getAudioData?.() ?? null;
    const data = rawData
      ? applyAudioSettings(rawData, this.globalSensitivity, this.globalSmoothing, this.globalPrevAudio ?? undefined)
      : null;
    this.globalPrevAudio = data;
    const tlMode = this.timelineMode;
    const tlTime = this.currentTimeSec;
    for (const layer of this.layers) {
      if (layer.visible === false || layer.opacity === 0) continue;
      if (tlMode) {
        if (layer.startTime != null && tlTime < layer.startTime) continue;
        if (layer.endTime   != null && tlTime >= layer.endTime)  continue;
      }

      // Apply per-layer sensitivity and smoothing overrides
      let layerData = data;
      if (rawData && hasDistinctLayerAudioSettings(layer, this.globalSensitivity, this.globalSmoothing)) {
        layerData = applyAudioSettings(
          rawData,
          layer.layerSensitivity ?? this.globalSensitivity,
          layer.layerSmoothing ?? this.globalSmoothing,
          this.layerPrevAudio.get(layer.id),
        );
        this.layerPrevAudio.set(layer.id, layerData);
      } else {
        this.layerPrevAudio.delete(layer.id);
      }

      const postFxFilter = buildLayerPostFxFilter(layer);
      const targetCtx = postFxFilter ? postFxCtx : wCtx;
      if (postFxFilter) {
        targetCtx.setTransform(1, 0, 0, 1, 0, 0);
        targetCtx.clearRect(0, 0, bufferW, bufferH);
      }

      targetCtx.save();
      targetCtx.scale(renderScale, renderScale);
      const renderCtx = this.getLogicalRenderCtx(targetCtx, renderScale);
      if (!postFxFilter) {
        targetCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        targetCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      }
      const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
      applyTransform(renderCtx, layerTransform, LW, lh);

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
        targetCtx.rect(cl * LW, ct * lh, (1 - cl - cr) * LW, (1 - ct - cb) * lh);
        targetCtx.clip();
      }
      if (applyGenericPulse) {
        const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, true);
        if (pulseScale !== 1) {
          targetCtx.translate(LW / 2, lh / 2);
          targetCtx.scale(pulseScale, pulseScale);
          targetCtx.translate(-LW / 2, -lh / 2);
        }
      }

      if (needsPulseCrop) {
        const cropW = Math.max(1, Math.round((1 - cl - cr) * LW));
        const cropH = Math.max(1, Math.round((1 - ct - cb) * lh));
        let entry = this.pulseCropCache.get(layer.id);
        if (!entry || entry.w !== cropW || entry.h !== cropH) {
          const canvas = new OffscreenCanvas(cropW, cropH);
          const ctx = canvas.getContext('2d')!;
          ctx.imageSmoothingQuality = 'high';
          entry = { canvas, ctx, w: cropW, h: cropH };
          this.pulseCropCache.set(layer.id, entry);
        }
        const cCtx = entry.ctx;
        cCtx.clearRect(0, 0, cropW, cropH);
        cCtx.save();
        cCtx.translate(-cl * LW, -ct * lh);

        if (layer.layerType === 'image') {
          const img = this.imageCache.get(layer.id);
          if (img && img.complete && img.naturalWidth > 0) {
            const { dx, dy, dw, dh } = computeDrawRect(img.naturalWidth, img.naturalHeight, LW, lh, layer.fit);
            cCtx.drawImage(img, dx, dy, dw, dh);
          }
        } else {
          const bitmap = this.getOrRenderTextLayer(layer, LW, lh);
          cCtx.drawImage(bitmap, 0, 0);
        }
        cCtx.restore();

        const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, layer.pulse);
        if (pulseScale !== 1) {
          targetCtx.translate(LW / 2, lh / 2);
          targetCtx.scale(pulseScale, pulseScale);
          targetCtx.translate(-LW / 2, -lh / 2);
        }
        targetCtx.drawImage(entry.canvas, cl * LW, ct * lh);
      } else if (layer.layerType === 'spectrum' && layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        renderSpectrum(
          renderCtx,
          layerData,
          LW,
          lh,
          palette,
          (layer.spectrumStyle ?? 'bars') as SpectrumStyle,
          layer.spectrumCommon,
          layer.spectrumParams,
        );
      } else if (layer.layerType === 'shape') {
        drawShape(renderCtx, layer, LW, lh, layerData ?? null);
      } else if (layer.layerType === 'image') {
        const img = this.imageCache.get(layer.id);
        if (img && img.complete && img.naturalWidth > 0) {
          const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, layer.pulse);
          const { dx, dy, dw, dh } = computeDrawRect(img.naturalWidth, img.naturalHeight, LW, lh, layer.fit);
          if (pulseScale !== 1) {
            targetCtx.translate(LW / 2, lh / 2);
            targetCtx.scale(pulseScale, pulseScale);
            targetCtx.translate(-LW / 2, -lh / 2);
          }
          targetCtx.drawImage(img, dx, dy, dw, dh);
        }
      } else if (layer.layerType === 'text' || layer.text !== undefined) {
        if (layer.pulse) {
          drawText(renderCtx, layer, LW, lh, layerData ?? null);
        } else {
          targetCtx.drawImage(this.getOrRenderTextLayer(layer, LW, lh), 0, 0);
        }
      } else if (layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
        const tunedData = applySpectrumCommonSettings(
          layerData,
          { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
        );
        EFFECTS[effectName]?.draw(renderCtx, tunedData, LW, lh, palette, effectParams);
      }

      targetCtx.restore();

      if (postFxFilter) {
        wCtx.save();
        wCtx.setTransform(1, 0, 0, 1, 0, 0);
        wCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
        wCtx.filter = postFxFilter;
        wCtx.drawImage(this.postFxCanvas!, 0, 0);
        wCtx.filter = 'none';
        wCtx.restore();
      }
    }

    // 2. Blit working canvas onto display canvas with global transform applied.
    // Clear first so previous frame content doesn't bleed (trail lives on workingCanvas).
    this.ctx.save();
    this.ctx.scale(renderScale, renderScale);
    this.ctx.clearRect(0, 0, LW, lh);
    applyTransform(this.ctx as unknown as Ctx2D, this.globalTransform, LW, lh);
    this.ctx.drawImage(this.workingCanvas, 0, 0, LW, lh);
    this.ctx.restore();
  }

  private handleResize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return; // Detached/offscreen canvas — dimensions are fixed
    const { width, height } = parent.getBoundingClientRect();

    if (this.fixedSize) {
      this.dpr = 1;
      this.canvas.width = Math.max(1, Math.floor(this.fixedSize.width));
      this.canvas.height = Math.max(1, Math.floor(this.fixedSize.height));
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
      this.requestRender();
      return;
    }

    // Cap buffer resolution by previewWidth — browser upscales to CSS size,
    // so effect proportions stay correct regardless of the chosen quality.
    const physDpr = window.devicePixelRatio || 1;
    const bufW = Math.max(1, Math.min(Math.floor(width * physDpr), this.previewWidth));
    this.dpr = bufW / width;
    this.canvas.width = bufW;
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.requestRender();
  }

  /**
   * Capture a thumbnail without touching the visible canvas.
   *
   * If a recent frame exists in the working canvas (audio was playing),
   * downscale it directly — zero extra rendering.
   * Otherwise render one synthetic frame into a dedicated offscreen canvas.
   */
  snapshotAsync(): Promise<Blob> {
    const THUMB_W = 480;
    const THUMB_H = 270;

    const thumb = new OffscreenCanvas(THUMB_W, THUMB_H);
    const tCtx = thumb.getContext('2d')!;

    // Fresh frame available — downscale with global transform applied
    const msSinceFrame = performance.now() - this.lastFrameTime;
    if (this.workingCanvas && msSinceFrame < 2000) {
      tCtx.save();
      applyTransform(tCtx as unknown as Ctx2D, this.globalTransform, THUMB_W, THUMB_H);
      tCtx.drawImage(this.workingCanvas, 0, 0, THUMB_W, THUMB_H);
      tCtx.restore();
      return thumb.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    }

    // No recent audio frame: render synthetic data into an intermediate canvas
    // (layers go there without global transform), then blit with global transform.
    const mid = new OffscreenCanvas(THUMB_W, THUMB_H);
    const mCtx = mid.getContext('2d')!;
    const data = makeDemoAudioData();
    mCtx.fillStyle = this.backgroundColor;
    mCtx.fillRect(0, 0, THUMB_W, THUMB_H);

    for (const layer of this.layers) {
      if (layer.visible === false || layer.opacity === 0) continue;
      mCtx.save();
      mCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      mCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      applyTransform(mCtx as unknown as Ctx2D, layer.transform ?? DEFAULT_TRANSFORM, THUMB_W, THUMB_H);
      if (layer.layerType === 'shape') {
        drawShape(mCtx as unknown as Ctx2D, layer, THUMB_W, THUMB_H, data);
      } else if (layer.layerType === 'spectrum') {
        const palette = layer.palette === 'custom' && layer.customPalette?.length
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        renderSpectrum(
          mCtx as unknown as Ctx2D,
          data,
          THUMB_W,
          THUMB_H,
          palette,
          (layer.spectrumStyle ?? 'bars') as SpectrumStyle,
          layer.spectrumCommon,
          layer.spectrumParams,
        );
      } else if (layer.layerType !== 'text' && layer.layerType !== 'image') {
        const palette = layer.palette === 'custom' && layer.customPalette?.length
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
        const tunedData = applySpectrumCommonSettings(
          data,
          { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
        );
        EFFECTS[effectName]?.draw(mCtx as unknown as Ctx2D, tunedData, THUMB_W, THUMB_H, palette, effectParams);
      }
      mCtx.restore();
    }

    tCtx.save();
    applyTransform(tCtx as unknown as Ctx2D, this.globalTransform, THUMB_W, THUMB_H);
    tCtx.drawImage(mid, 0, 0);
    tCtx.restore();
    return thumb.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  }

  destroy(): void {
    this.stop();
    this.resizeObserver.disconnect();
    this.imageCache.clear();
    this.textCache.clear();
    this.postFxCanvas = null;
    this.postFxCtx = null;
  }
}

function makeDemoAudioData(): AudioData {
  const frequencies = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    // Bass-heavy curve with some mid presence and high rolloff
    const norm = i / 1024;
    const bass = Math.exp(-norm * 6) * 0.85;
    const mid = Math.exp(-Math.pow((norm - 0.18) * 8, 2)) * 0.55;
    const peaks = Math.sin(i / 4.5) * 0.12 * Math.exp(-norm * 3);
    frequencies[i] = Math.max(0, Math.min(1, bass + mid + peaks));
  }
  const waveform = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    waveform[i] = Math.sin(i / 8) * 0.5 + Math.sin(i / 3.3) * 0.2;
  }
  const octaveBands = new Float32Array(30);
  // Simulate 1/3 octave bands with bass-heavy profile (like real music)
  for (let i = 0; i < 30; i++) {
    const norm = i / 30;
    // Bass-heavy exponential decay + some mid presence
    const bass = Math.exp(-norm * 5) * 0.85;
    const mid = Math.exp(-Math.pow((norm - 0.2) * 6, 2)) * 0.45;
    const treble = Math.exp(-Math.pow((norm - 0.7) * 4, 2)) * 0.25;
    const noise = Math.sin(i * 0.5) * 0.08 * Math.exp(-norm * 3);
    octaveBands[i] = Math.max(0, Math.min(1, bass + mid + treble + noise));
  }
  return {
    frequencies, waveform, octaveBands,
    bass: 0.72, mid: 0.48, treble: 0.22,
    subBass: 0.65, presence: 0.38, air: 0.15,
    energy: 0.62, energySmoothed: 0.58,
    spectralCentroid: 0.22, spectralFlux: 0.4,
    isBeat: false, bpm: 128, beatStrength: 0,
    timeSinceLastBeat: 300, beatPhase: 0.5,
    deltaTime: 1 / 30,
    onsetStrength: 0.3, kick: 0.6, snare: 0.3, hat: 0.15,
    beatConfidence: 0.8, tempoStability: 0.9, transientRate: 0.3,
    pitchHz: 0, pitchClass: -1, pitchConfidence: 0,
    tonalRatio: 0.6, noiseRatio: 0.4,
    spectralRolloff: 0.35, spectralRolloffHz: 3500,
    spectralFlatness: 0.3, spectralSpread: 0.25,
    spectralSkewness: 0.5, spectralKurtosis: 2.0,
    crestFactor: 4, loudnessDb: -14, dynamicRangeDb: 12,
    energySlope: 0,
    novelty: 0.2,
    feltImpact: 0.42,
    feltHit: false,
    feltHitStrength: 0,
    rawImpact: 0.28,
    impactFloor: 0.12,
    impactPeak: 0.5,
    impactEventCandidate: 0.18,
    freshAttack: 0.16,
  };
}
