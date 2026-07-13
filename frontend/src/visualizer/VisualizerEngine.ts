import type { AudioData } from '../audio/types.js';
import { getPalette } from './palettes.js';
import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './transform.js';
import { ensureFont } from './fontLoader.js';
import { collectLayerText, RENDER_FALLBACK_FONTS } from './fonts.js';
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
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, applyLayerTransform, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, buildLayerPostFxFilter, computePulseScale, resolveTextFrame, resolveTextLineHeight, applyImageShapeClip, isImageClipMaskActive, computeImageClipPanPixelShift, isLayerWarpActive, drawWarpedCanvas, isLayerActiveAtTime, resolveActiveSubtitleCueText } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import { makeStaticVisualPreviewAudioData } from './previewFakeAudio.js';
import { type GifFrameData, decodeGifFrames, gifFrameAtTime, closeGifFrames } from './gifUtils.js';
import {
  loadThreeModule,
  buildTest3dLayerState,
  disposeTest3dLayerState,
  renderTest3dLayer,
  test3dStateNeedsRebuild,
  type Test3dLayerState,
} from './test3dLayer.js';
import { DEFAULT_THREE_D_EFFECT, getThreeDEffectDefaults, type ThreeDEffectName } from './threeDEffects/registry.js';

export class VisualizerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private layers: Layer[] = [];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;
  private globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
  private cropToDefaultRatio = false;
  private backgroundColor = '#0a0a0f';
  private workingCanvas: OffscreenCanvas | null = null;
  private workingCtx: OffscreenCanvasRenderingContext2D | null = null;
  private postFxCanvas: OffscreenCanvas | null = null;
  private postFxCtx: OffscreenCanvasRenderingContext2D | null = null;
  private warpCanvas: OffscreenCanvas | null = null;
  private warpCtx: OffscreenCanvasRenderingContext2D | null = null;
  private fixedSize: { width: number; height: number } | null = null;
  private imageCache = new Map<string, HTMLImageElement>();
  /** Source URL last wired into imageCache / gifFrameCache per layer. */
  private imageLoadedUrlById = new Map<string, string>();
  /** Decoded frames for animated GIF layers, keyed by layer id. */
  private gifFrameCache = new Map<string, GifFrameData>();
  private textCache = new Map<string, { canvas: OffscreenCanvas; key: string }>();
  private pulseCropCache = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; w: number; h: number }>();
  private lastFrameTime = 0;
  private previewWidth = 1280;
  private preloadPromise: Promise<void> | null = null;
  // Per-layer previous AudioData for layer-specific smoothing
  private layerPrevAudio = new Map<string, AudioData>();
  private globalPrevAudio: AudioData | null = null;
  private globalSensitivity = DEFAULT_AUDIO_SENSITIVITY;
  private crossingDetectors: CrossingConfig[] = [];
  private globalSmoothing = DEFAULT_AUDIO_SMOOTHING;
  private timelineMode = false;
  private currentTimeSec = 0;
  private realtime = true;
  private readonly statefulEffectCache = new Map<string, BaseEffect>();
  private readonly statefulSpectrumCache = new Map<string, BaseSpectrumRenderer>();
  /** Diagnostic prototype ("3d" test layer): loaded lazily, only when a project actually uses one. */
  private threeModule: typeof import('three') | null = null;
  private threeLoadStarted = false;
  private readonly test3dStates = new Map<string, Test3dLayerState>();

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
    pruneStatefulEffectCache(this.statefulEffectCache, layers);
    pruneStatefulSpectrumCache(this.statefulSpectrumCache, layers);

    const activeIds = new Set(layers.map(l => l.id));
    // Evict stale image/gif caches (union of both maps to catch gif-only entries)
    const allCachedIds = new Set([...this.imageCache.keys(), ...this.gifFrameCache.keys()]);
    for (const id of allCachedIds) {
      if (!activeIds.has(id)) this.evictImage(id);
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
    for (const [id, state] of this.test3dStates) {
      if (!activeIds.has(id)) {
        disposeTest3dLayerState(state);
        this.test3dStates.delete(id);
      }
    }
    for (const layer of layers) {
      if (layer.layerType !== 'image') continue;
      if (!layer.imageDataUrl) {
        this.evictImage(layer.id);
        continue;
      }
      const sameUrl = this.imageLoadedUrlById.get(layer.id) === layer.imageDataUrl;
      if (layer.isAnimatedGif) {
        if (!sameUrl) {
          // New URL: evict old frames and restart decode.
          this.evictImage(layer.id);
          this.imageLoadedUrlById.set(layer.id, layer.imageDataUrl);
        }
        // Start decode if not already done (also handles isAnimatedGif transitioning from false→true).
        if (!this.gifFrameCache.has(layer.id)) {
          void this.decodeGifLayer(layer.id, layer.imageDataUrl);
        }
      } else {
        if (!sameUrl || !this.imageCache.has(layer.id)) {
          this.evictImage(layer.id);
          this.imageLoadedUrlById.set(layer.id, layer.imageDataUrl);
          const img = new Image();
          img.src = layer.imageDataUrl;
          this.imageCache.set(layer.id, img);
        }
      }
    }
    this.preloadPromise = this.runPreload(layers);
    this.requestRender();
  }

  private evictImage(id: string): void {
    const gifData = this.gifFrameCache.get(id);
    if (gifData) {
      closeGifFrames(gifData);
      this.gifFrameCache.delete(id);
    }
    this.imageCache.delete(id);
    this.imageLoadedUrlById.delete(id);
  }

  private async decodeGifLayer(id: string, url: string): Promise<void> {
    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const blob = await response.blob();
      const gifData = await decodeGifFrames(blob);
      if (!gifData) return;
      // Discard if the layer's URL has changed or frames already stored (concurrent call).
      if (this.imageLoadedUrlById.get(id) !== url || this.gifFrameCache.has(id)) {
        closeGifFrames(gifData);
        return;
      }
      this.gifFrameCache.set(id, gifData);
      this.requestRender();
    } catch { /* ignore */ }
  }

  /**
   * Returns the draw source and natural dimensions for an image layer.
   * Prefers decoded GIF frames over the static HTMLImageElement.
   * timestamp is the RAF timestamp in milliseconds.
   */
  private getLayerImageSource(
    id: string, timestamp: number,
  ): { source: CanvasImageSource; natW: number; natH: number } | null {
    const gifData = this.gifFrameCache.get(id);
    if (gifData) {
      const bmp = gifFrameAtTime(gifData, timestamp);
      return { source: bmp, natW: bmp.width, natH: bmp.height };
    }
    const img = this.imageCache.get(id);
    if (img && img.complete && img.naturalWidth > 0) {
      return { source: img, natW: img.naturalWidth, natH: img.naturalHeight };
    }
    return null;
  }

  /**
   * Renders (or reuses) the WebGL canvas for a "3d" layer.
   * Returns null on the first call while three.js is still loading — the load
   * triggers a re-render once ready, same pattern as GIF decode.
   */
  private getTest3dCanvas(layer: Layer, w: number, h: number, audioData: AudioData | null): OffscreenCanvas | null {
    if (!this.threeModule) {
      if (!this.threeLoadStarted) {
        this.threeLoadStarted = true;
        void loadThreeModule().then(mod => {
          this.threeModule = mod;
          this.requestRender();
        });
      }
      return null;
    }
    const effectName = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
    const params = { ...getThreeDEffectDefaults(effectName), ...layer.threeDParams };
    let state = this.test3dStates.get(layer.id);
    if (!state || test3dStateNeedsRebuild(state, effectName, params)) {
      if (state) disposeTest3dLayerState(state);
      state = buildTest3dLayerState(this.threeModule, effectName, w, h, params);
      this.test3dStates.set(layer.id, state);
    }
    const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
      ? layer.customPalette
      : getPalette(layer.palette ?? 'neon');
    return renderTest3dLayer(state, w, h, this.currentTimeSec, audioData, palette, params);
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
      if ((layer.layerType === 'text' || layer.layerType === 'subtitles') && layer.fontFamily) {
        families.add(layer.fontFamily);
      }
    }

    for (const family of families) {
      tasks.push(ensureFont(family, textHint).catch(() => {}));
    }

    await Promise.all(tasks);
    try {
      await document.fonts.ready;
    } catch {
      /* ignore */
    }

    // Drop bitmaps drawn before fonts settled (same cache key as post-load would
    // otherwise keep a fallback-font render).
    for (const layer of layers) {
      if (layer.layerType === 'text' || layer.layerType === 'subtitles' || layer.text !== undefined) {
        this.textCache.delete(layer.id);
      }
    }

    for (const layer of layers) {
      if (layer.layerType !== 'text' && layer.layerType !== 'subtitles') continue;
      if (layer.pulse) continue;
      const renderLayer = layer.layerType === 'subtitles'
        ? { ...layer, text: resolveActiveSubtitleCueText(layer, this.currentTimeSec) ?? '' }
        : layer;
      this.getOrRenderTextLayer(renderLayer, lw, lh);
    }

    this.requestRender();
  }

  setTransform(t: Partial<EffectTransform>): void {
    this.globalTransform = { ...this.globalTransform, ...t };
    this.requestRender();
  }

  setCropToDefaultRatio(v: boolean): void {
    this.cropToDefaultRatio = v;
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

  setCrossingDetectors(detectors: CrossingConfig[]): void {
    this.crossingDetectors = detectors;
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
    return JSON.stringify([
      layer.text, fontFamily, fontSize,
      layer.fontWeight, layer.fontStyle,
      layer.textColor, layer.textDecoration,
      layer.textStrokeEnabled, layer.textStrokeColor,
      layer.textStrokeOpacity, layer.textStrokeWidth,
      layer.textAlign, resolveTextLineHeight(layer), resolveTextFrame(layer.textFrame), lh,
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

  private loop = (timestamp: number): void => {
    if (!this.realtime) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    this.drawFrame(timestamp);
  }

  private drawFrame(timestamp: number): void {

    // Cap preview at 30 fps — halves render work vs 60 fps monitor. Only throttle the
    // continuous realtime loop: a paused requestRender() must always draw the latest
    // state, otherwise a quick burst of edits (e.g. dragging a slider while paused) can
    // get its last draw silently dropped and leave a stale frame on screen until the
    // realtime loop starts up again and self-corrects.
    if (this.realtime && timestamp - this.lastFrameTime < 1000 / 30) return;
    this.lastFrameTime = timestamp;

    // Always render at 1920px logical width — effects keep correct proportions.
    // Buffer resolution is controlled by previewWidth in handleResize().
    const LW = 1920;
    const scale = this.canvas.width / LW;
    const outLh = Math.round(this.canvas.height / scale);
    // When cropToDefaultRatio is on, layers always compose onto a fixed 16:9 frame —
    // the actual output aspect only crops/zooms into it at the final blit below.
    const lh = this.cropToDefaultRatio ? 1080 : outLh;

    // Ensure working canvas exists and matches current logical dimensions.
    // The working canvas accumulates the trail; layers are drawn here WITHOUT
    // the global transform so that all layers composite identically.
    if (!this.workingCanvas || this.workingCanvas.width !== LW || this.workingCanvas.height !== lh) {
      this.workingCanvas = new OffscreenCanvas(LW, lh);
      this.workingCtx = this.workingCanvas.getContext('2d')!;
      this.workingCtx.imageSmoothingQuality = 'high';
    }
    const wCtx = this.workingCtx!;
    if (!this.postFxCanvas || this.postFxCanvas.width !== LW || this.postFxCanvas.height !== lh) {
      this.postFxCanvas = new OffscreenCanvas(LW, lh);
      this.postFxCtx = this.postFxCanvas.getContext('2d')!;
      this.postFxCtx.imageSmoothingQuality = 'high';
    }
    const postFxCtx = this.postFxCtx!;
    if (!this.warpCanvas || this.warpCanvas.width !== LW || this.warpCanvas.height !== lh) {
      this.warpCanvas = new OffscreenCanvas(LW, lh);
      this.warpCtx = this.warpCanvas.getContext('2d')!;
      this.warpCtx.imageSmoothingQuality = 'high';
    }
    const warpCtx = this.warpCtx!;

    // 1. Render background trail + all layers into working canvas (per-layer transforms only)
    wCtx.fillStyle = toRgba(this.backgroundColor, trailAlpha(30));
    wCtx.fillRect(0, 0, LW, lh);

    const rawData = this.getAudioData?.() ?? null;
    const data = rawData
      ? applyAudioSettings(rawData, this.globalSensitivity, this.globalSmoothing, this.globalPrevAudio ?? undefined)
      : null;
    this.globalPrevAudio = data;
    const tlMode = this.timelineMode;
    const tlTime = this.currentTimeSec;
    for (const layer of this.layers) {
      if (layer.visible === false || layer.opacity === 0) continue;
      if (tlMode && !isLayerActiveAtTime(layer, tlTime)) continue;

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
        targetCtx.clearRect(0, 0, LW, lh);
      }
      const warpActive = isLayerWarpActive(layer.warp);
      const renderCtx = warpActive ? warpCtx : targetCtx;
      if (warpActive) {
        renderCtx.clearRect(0, 0, LW, lh);
      }

      renderCtx.save();
      if (!warpActive && !postFxFilter) {
        renderCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        renderCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      }
      if (!warpActive) {
        applyLayerTransform(renderCtx as unknown as Ctx2D, layer, LW, lh, this.currentTimeSec);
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
        ? { ...layer, text: resolveActiveSubtitleCueText(layer, this.currentTimeSec) ?? '' }
        : layer;

      if (hasCrop && !needsPulseCrop) {
        renderCtx.beginPath();
        renderCtx.rect(cl * LW, ct * lh, (1 - cl - cr) * LW, (1 - ct - cb) * lh);
        renderCtx.clip();
      }
      if (applyGenericPulse) {
        const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, true);
        if (pulseScale !== 1) {
          renderCtx.translate(LW / 2, lh / 2);
          renderCtx.scale(pulseScale, pulseScale);
          renderCtx.translate(-LW / 2, -lh / 2);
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
          const imgSrc = this.getLayerImageSource(layer.id, timestamp);
          if (imgSrc) {
            const { source, natW, natH } = imgSrc;
            if (isImageClipMaskActive(layer)) {
              applyImageShapeClip(
                cCtx as unknown as Ctx2D,
                layer,
                LW,
                lh,
                layerData ?? null,
                LW / 2 - cl * LW,
                lh / 2 - ct * lh,
              );
            }
            const { dx, dy, dw, dh } = computeDrawRect(natW, natH, LW, lh, layer.fit);
            const { px, py } = computeImageClipPanPixelShift(layer, LW, lh, dx, dy, dw, dh);
            cCtx.drawImage(source, dx + px, dy + py, dw, dh);
          }
        } else {
          const bitmap = this.getOrRenderTextLayer(textRenderLayer, LW, lh);
          cCtx.drawImage(bitmap, 0, 0);
        }
        cCtx.restore();

        const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, layer.pulse);
        if (pulseScale !== 1) {
          renderCtx.translate(LW / 2, lh / 2);
          renderCtx.scale(pulseScale, pulseScale);
          renderCtx.translate(-LW / 2, -lh / 2);
        }
        renderCtx.drawImage(entry.canvas, cl * LW, ct * lh);
      } else if (layer.layerType === 'spectrum' && layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        renderSpectrum(
          renderCtx as unknown as Ctx2D,
          layerData,
          LW,
          lh,
          palette,
          (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
          layer.spectrumCommon,
          { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [] },
          { cache: this.statefulSpectrumCache, layerId: layer.id },
          this.crossingDetectors,
        );
      } else if (layer.layerType === 'shape') {
        drawShape(renderCtx as unknown as Ctx2D, layer, LW, lh, layerData ?? null);
      } else if (layer.layerType === '3d') {
        const canvas3d = this.getTest3dCanvas(layer, LW, lh, layerData ?? null);
        if (canvas3d) renderCtx.drawImage(canvas3d, 0, 0, LW, lh);
      } else if (layer.layerType === 'image') {
        const imgSrc = this.getLayerImageSource(layer.id, timestamp);
        if (imgSrc) {
          const { source, natW, natH } = imgSrc;
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(renderCtx as unknown as Ctx2D, layer, LW, lh, layerData ?? null);
          }
          const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, pulseAfterWarp ? false : layer.pulse);
          const { dx, dy, dw, dh } = computeDrawRect(natW, natH, LW, lh, layer.fit);
          const { px, py } = computeImageClipPanPixelShift(layer, LW, lh, dx, dy, dw, dh);
          if (pulseScale !== 1) {
            renderCtx.translate(LW / 2, lh / 2);
            renderCtx.scale(pulseScale, pulseScale);
            renderCtx.translate(-LW / 2, -lh / 2);
          }
          renderCtx.drawImage(source, dx + px, dy + py, dw, dh);
        }
      } else if (layer.layerType === 'text' || layer.layerType === 'subtitles' || layer.text !== undefined) {
        if (layer.pulse) {
          drawText(renderCtx as unknown as Ctx2D, textRenderLayer, LW, lh, layerData ?? null);
        } else {
          renderCtx.drawImage(this.getOrRenderTextLayer(textRenderLayer, LW, lh), 0, 0);
        }
      } else if (layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams, crossingSources: layer.crossingSources ?? [] };
        const tunedData = applySpectrumCommonSettings(
          layerData,
          { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
        );
        resolveEffectInstanceForDraw(this.statefulEffectCache, layer.id, effectName).draw(
          renderCtx as unknown as Ctx2D,
          tunedData,
          LW,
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
        applyLayerTransform(targetCtx as unknown as Ctx2D, layer, LW, lh, this.currentTimeSec);
        if (pulseAfterWarp) {
          const pulseScale = computePulseScale(layerData ?? null, layer.pulseIntensity ?? 0.3, true);
          if (pulseScale !== 1) {
            targetCtx.translate(LW / 2, lh / 2);
            targetCtx.scale(pulseScale, pulseScale);
            targetCtx.translate(-LW / 2, -lh / 2);
          }
        }
        drawWarpedCanvas(targetCtx as unknown as Ctx2D, this.warpCanvas!, layer.warp, LW, lh);
        targetCtx.restore();
      }

      if (postFxFilter) {
        wCtx.save();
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
    this.ctx.scale(scale, scale);
    this.ctx.clearRect(0, 0, LW, outLh);
    if (this.cropToDefaultRatio) {
      // Fold an automatic "cover" scale into the global transform so the fixed 16:9
      // working canvas always fully covers the (possibly differently-shaped) output
      // frame — the user's own transform offset/scale then pans/zooms within that.
      const coverScale = Math.max(1, outLh / lh);
      const blitTransform = { ...this.globalTransform, scale: this.globalTransform.scale * coverScale };
      applyTransform(this.ctx as unknown as Ctx2D, blitTransform, LW, outLh, LW, lh);
    } else {
      applyTransform(this.ctx as unknown as Ctx2D, this.globalTransform, LW, outLh);
    }
    this.ctx.drawImage(this.workingCanvas, 0, 0);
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
   *
   * @param aspectRatio e.g. `16:9`, `9:16` — output JPEG matches canvas aspect (long edge ≈480px).
   */
  snapshotAsync(aspectRatio: string): Promise<Blob> {
    const { w: THUMB_W, h: THUMB_H } = thumbnailPixelsForAspect(aspectRatio);

    const thumb = new OffscreenCanvas(THUMB_W, THUMB_H);
    const tCtx = thumb.getContext('2d')!;

    // Fast path: downscale from the working canvas only when a recent frame exists
    // AND its aspect ratio matches the thumbnail exactly. A mismatch (e.g. the preview
    // panel is constrained to a non-project aspect ratio by the UI layout) would cause
    // drawImage to stretch layers relative to each other.
    const msSinceFrame = performance.now() - this.lastFrameTime;
    if (this.workingCanvas && msSinceFrame < 2000) {
      if (this.cropToDefaultRatio) {
        // workingCanvas is always the fixed 16:9 authoring frame in this mode —
        // cover-crop it into the thumbnail instead of requiring an aspect match.
        const coverScale = Math.max(THUMB_W / this.workingCanvas.width, THUMB_H / this.workingCanvas.height);
        const blitTransform = { ...this.globalTransform, scale: this.globalTransform.scale * coverScale };
        tCtx.save();
        applyTransform(tCtx as unknown as Ctx2D, blitTransform, THUMB_W, THUMB_H, this.workingCanvas.width, this.workingCanvas.height);
        tCtx.drawImage(this.workingCanvas, 0, 0);
        tCtx.restore();
        return thumb.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
      }
      const wAR = this.workingCanvas.width / this.workingCanvas.height;
      const tAR = THUMB_W / THUMB_H;
      if (Math.abs(wAR - tAR) < 0.01) {
        tCtx.save();
        applyTransform(tCtx as unknown as Ctx2D, this.globalTransform, THUMB_W, THUMB_H);
        tCtx.drawImage(this.workingCanvas, 0, 0, THUMB_W, THUMB_H);
        tCtx.restore();
        return thumb.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
      }
    }

    // Fallback: render a synthetic static frame at exact thumbnail dimensions
    // (or the fixed 16:9 authoring frame, cover-cropped in below, in crop mode).
    // Renders all layer types so the thumbnail represents the full project design.
    const { w: MID_W, h: MID_H } = this.cropToDefaultRatio ? thumbnailPixelsForAspect('16:9') : { w: THUMB_W, h: THUMB_H };
    const mid = new OffscreenCanvas(MID_W, MID_H);
    const mCtx = mid.getContext('2d')!;
    const data = makeStaticVisualPreviewAudioData();
    mCtx.fillStyle = this.backgroundColor;
    mCtx.fillRect(0, 0, MID_W, MID_H);

    for (const layer of this.layers) {
      if (layer.visible === false || layer.opacity === 0) continue;
      mCtx.save();
      mCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      mCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      applyLayerTransform(mCtx as unknown as Ctx2D, layer, MID_W, MID_H, this.currentTimeSec);
      if (layer.layerType === 'shape') {
        drawShape(mCtx as unknown as Ctx2D, layer, MID_W, MID_H, data);
      } else if (layer.layerType === 'spectrum') {
        const palette = layer.palette === 'custom' && layer.customPalette?.length
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        renderSpectrum(
          mCtx as unknown as Ctx2D,
          data,
          MID_W,
          MID_H,
          palette,
          (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
          layer.spectrumCommon,
          { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [] },
          { cache: this.statefulSpectrumCache, layerId: layer.id },
          this.crossingDetectors,
        );
      } else if (layer.layerType === 'image') {
        const imgSrc = this.getLayerImageSource(layer.id, performance.now());
        if (imgSrc) {
          const { source, natW, natH } = imgSrc;
          const { dx, dy, dw, dh } = computeDrawRect(natW, natH, MID_W, MID_H, layer.fit);
          const { px, py } = computeImageClipPanPixelShift(layer, MID_W, MID_H, dx, dy, dw, dh);
          mCtx.drawImage(source, dx + px, dy + py, dw, dh);
        }
      } else if (layer.layerType === 'subtitles') {
        drawText(mCtx as unknown as Ctx2D, { ...layer, text: layer.cues?.[0]?.text ?? '' }, MID_W, MID_H, null);
      } else if (layer.layerType === 'text' || layer.text !== undefined) {
        drawText(mCtx as unknown as Ctx2D, layer, MID_W, MID_H, null);
      } else {
        const palette = layer.palette === 'custom' && layer.customPalette?.length
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams, crossingSources: layer.crossingSources ?? [] };
        const tunedData = applySpectrumCommonSettings(
          data,
          { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
        );
        resolveEffectInstanceForDraw(this.statefulEffectCache, layer.id, effectName).draw(
          mCtx as unknown as Ctx2D,
          tunedData,
          MID_W,
          MID_H,
          palette,
          effectParams,
        );
      }
      mCtx.restore();
    }

    tCtx.save();
    if (this.cropToDefaultRatio) {
      const coverScale = Math.max(THUMB_W / MID_W, THUMB_H / MID_H);
      const blitTransform = { ...this.globalTransform, scale: this.globalTransform.scale * coverScale };
      applyTransform(tCtx as unknown as Ctx2D, blitTransform, THUMB_W, THUMB_H, MID_W, MID_H);
    } else {
      applyTransform(tCtx as unknown as Ctx2D, this.globalTransform, THUMB_W, THUMB_H);
    }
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
    for (const state of this.test3dStates.values()) disposeTest3dLayerState(state);
    this.test3dStates.clear();
  }
}

/** ~same pixel count as legacy 480×270 for 16:9; preserves canvas AR for 9:16 etc. */
function thumbnailPixelsForAspect(aspectRatio: string, maxLongEdge = 480): { w: number; h: number } {
  const parts = aspectRatio.split(':').map(s => Number(String(s).trim()));
  const ok = parts.length === 2 && parts.every(n => Number.isFinite(n) && n > 0);
  const rw = ok ? parts[0]! : 16;
  const rh = ok ? parts[1]! : 9;
  if (rw >= rh) {
    return { w: maxLongEdge, h: Math.max(1, Math.round(maxLongEdge * rh / rw)) };
  }
  return { w: Math.max(1, Math.round(maxLongEdge * rw / rh)), h: maxLongEdge };
}

