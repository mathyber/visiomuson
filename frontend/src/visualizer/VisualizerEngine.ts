import type { AudioData } from '../audio/types.js';
import { getPalette } from './palettes.js';
import type { Layer, LayerProcessorInstance, ProcessorChainFields } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './transform.js';
import { ensureFont } from './fontLoader.js';
import { collectLayerText, RENDER_FALLBACK_FONTS } from './fonts.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import type { BaseEffect } from '@shared/effects/BaseEffect.js';
import { getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';
import { pruneStatefulEffectCache, resolveEffectInstanceForDraw } from '@shared/effects/perLayerStatefulEffects.js';
import type { ProcessorModule } from '@shared/modules/types.js';
import { resolvePluginProcessorInstance, resolvePluginPalette, prunePluginProcessorCache, PROJECT_PLUGIN_SCOPE, type PluginProcessorCache } from '@shared/modules/processors/resolvePluginProcessor.js';
import { collectOrderedUniqueLayerColors, resolveLayerPaletteColors } from '../layerColorRemap.js';
import type { BaseSpectrumRenderer } from '@shared/spectrum/BaseSpectrumRenderer.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  pruneStatefulSpectrumCache,
  renderSpectrum,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, drawShape, applyTransform, transformPoint, applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings, resolveTextFrame, applyImageShapeClip, isImageClipMaskActive, computeImageClipPanPixelShift, isLayerActiveAtTime, resolveActiveSubtitleCueText, resolveKaraokeWordStates, generatorResScale, applyGeneratorContentScale } from '@shared/renderUtils.js';
import { warpProcessor, postFxProcessor, layerMotionProcessor, transformProcessor, pulseProcessor, cropProcessor, opacityProcessor } from '@shared/modules/processors/index.js';
import { resolveProcessorChain } from '@shared/modules/resolveProcessorChain.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import type { Ctx2D } from '@shared/canvas.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR } from '@shared/audioDefaults.js';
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

/** `Layer` plus the render-only karaoke word state resolved per-frame for a subtitle layer.
 *  Never persisted — `karaokeWords` only ever exists on the synthetic object built right before
 *  a `drawText`/text-cache call, see `resolveKaraokeWordStates`. */
type TextRenderLayer = Layer & { karaokeWords?: { text: string; sung: boolean }[] };

export class VisualizerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private layers: Layer[] = [];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;
  private globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
  /** Project-level processor chain (crop/pulse/warp/transform/motion/postFx applied once to the
   * whole composited scene) — same shape and semantics as `Layer.processors[]`, see `ProcessorChainFields`'s
   * doc comment in `api/client.ts`. `transform` itself stays on `globalTransform` above; this only
   * holds the OTHER steps' values plus the `processors[]` order/bypass array. */
  private globalProcessing: ProcessorChainFields = {};
  private cropToDefaultRatio = false;
  private backgroundColor = DEFAULT_BACKGROUND_COLOR;
  private workingCanvas: OffscreenCanvas | null = null;
  private workingCtx: OffscreenCanvasRenderingContext2D | null = null;
  /** Generic 2-buffer ping-pong pool every layer's processor chain reads/writes through
   * (migration phase 6) — replaces the old named `postFxCanvas`/`warpCanvas`, which only worked
   * because exactly two fixed-order stages existed. A chain of any length/order only ever needs 2:
   * each processor's output becomes the next one's input. */
  private bufferA: OffscreenCanvas | null = null;
  private bufferACtx: OffscreenCanvasRenderingContext2D | null = null;
  private bufferB: OffscreenCanvas | null = null;
  private bufferBCtx: OffscreenCanvasRenderingContext2D | null = null;
  /** Same ping-pong pair as bufferA/B, but sized above LW×lh for a layer whose `transform.scale`
   * zooms in — see drawFrame()'s `layerScaleUp` comment. Only one pair: layers run sequentially,
   * so whichever zoomed layer is current just resizes this pool instead of every layer paying for
   * its own oversized buffers. */
  private bufferScaledA: OffscreenCanvas | null = null;
  private bufferScaledACtx: OffscreenCanvasRenderingContext2D | null = null;
  private bufferScaledB: OffscreenCanvas | null = null;
  private bufferScaledBCtx: OffscreenCanvasRenderingContext2D | null = null;
  private fixedSize: { width: number; height: number } | null = null;
  private imageCache = new Map<string, HTMLImageElement>();
  /** Source URL last wired into imageCache / gifFrameCache per layer. */
  private imageLoadedUrlById = new Map<string, string>();
  /** Decoded frames for animated GIF layers, keyed by layer id. */
  private gifFrameCache = new Map<string, GifFrameData>();
  private textCache = new Map<string, { canvas: OffscreenCanvas; key: string }>();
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
  /** Every repeatable 'plugin' processor instance (built-in kinds + 'aiCustom'), across both the
   * per-layer chains and the project-level chain — one shared cache keyed by
   * `${scopeId}:${instance.id}`, see `resolvePluginProcessor.ts`. */
  private readonly pluginProcessorCache: PluginProcessorCache = new Map<string, ProcessorModule>();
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

  /**
   * Human-readable runtime problem for a layer's current effect (e.g. a sandboxed AI effect that
   * failed to compile/run), or `null` if it's fine or doesn't report this. For the layer editor
   * UI to poll — see `BaseEffect.getRuntimeIssue`'s doc comment for why this can't be pushed.
   */
  getEffectRuntimeIssue(layerId: string, effectName: string): { message: string; kind: 'compile' | 'runtime' } | null {
    return this.statefulEffectCache.get(`${layerId}:${effectName}`)?.getRuntimeIssue?.() ?? null;
  }

  /** Same as `getEffectRuntimeIssue`, for one 'plugin' processor instance instead of the generator
   * — see `AiProcessorPromptSection.tsx`'s poll. `scopeId` is the owning layer's id, or
   * `PROJECT_PLUGIN_SCOPE` for the project-level chain. */
  getProcessorRuntimeIssue(scopeId: string, instanceId: string): { message: string; kind: 'compile' | 'runtime' } | null {
    return this.pluginProcessorCache.get(`${scopeId}:${instanceId}`)?.getRuntimeIssue?.() ?? null;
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
    prunePluginProcessorCache(this.pluginProcessorCache, layers, this.globalProcessing.processors);

    const activeIds = new Set(layers.map(l => l.id));
    // Evict stale image/gif caches (union of both maps to catch gif-only entries)
    const allCachedIds = new Set([...this.imageCache.keys(), ...this.gifFrameCache.keys()]);
    for (const id of allCachedIds) {
      if (!activeIds.has(id)) this.evictImage(id);
    }
    for (const id of this.textCache.keys()) {
      if (!activeIds.has(id)) this.textCache.delete(id);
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
      if (resolveGeneratorType(layer) !== 'image') continue;
      const imageDataUrl = layer.imageParams?.imageDataUrl as string | undefined;
      if (!imageDataUrl) {
        this.evictImage(layer.id);
        continue;
      }
      const sameUrl = this.imageLoadedUrlById.get(layer.id) === imageDataUrl;
      if (layer.imageParams?.isAnimatedGif) {
        if (!sameUrl) {
          // New URL: evict old frames and restart decode.
          this.evictImage(layer.id);
          this.imageLoadedUrlById.set(layer.id, imageDataUrl);
        }
        // Start decode if not already done (also handles isAnimatedGif transitioning from false→true).
        if (!this.gifFrameCache.has(layer.id)) {
          void this.decodeGifLayer(layer.id, imageDataUrl);
        }
      } else {
        if (!sameUrl || !this.imageCache.has(layer.id)) {
          this.evictImage(layer.id);
          this.imageLoadedUrlById.set(layer.id, imageDataUrl);
          const img = new Image();
          img.src = imageDataUrl;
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
    return renderTest3dLayer(state, w, h, this.currentTimeSec, audioData, palette, params, layer.generatorContentScale ?? 1);
  }

  /** Resolves when fonts are loaded, images decoded, and text caches pre-rendered. */
  waitForPreload(): Promise<void> {
    return this.preloadPromise ?? Promise.resolve();
  }

  private async runPreload(layers: Layer[]): Promise<void> {
    // Must match drawFrame()'s LW/lh exactly (see its comment) — getOrRenderTextLayer() caches
    // by layer id with a key that doesn't include width, so a mismatched lw here would make the
    // first real frame reuse a wrong-sized cached canvas instead of re-rendering it.
    const qualityPx = this.canvas.width > 0 ? Math.min(this.canvas.width, this.canvas.height) : 1080;
    const lw = this.cropToDefaultRatio ? Math.round(qualityPx * 16 / 9) : (this.canvas.width || 1920);
    const lh = this.cropToDefaultRatio ? qualityPx
      : (this.canvas.width > 0 ? this.canvas.height : 1080);

    const tasks: Promise<void>[] = [];
    const textHint = collectLayerText(layers);
    const families = new Set<string>(RENDER_FALLBACK_FONTS);

    for (const layer of layers) {
      const gt = resolveGeneratorType(layer);
      if (gt === 'image') {
        const img = this.imageCache.get(layer.id);
        if (img) tasks.push(img.decode().catch(() => {}));
      }
      const layerFontFamily = layer.textParams?.fontFamily;
      if ((gt === 'text' || gt === 'subtitles') && typeof layerFontFamily === 'string') {
        families.add(layerFontFamily);
      }
      if (gt === 'effect' && layer.effect === 'aicustom' && typeof layer.effectParams?.aiSource === 'string'
        && aiSourceUsesFont(layer.effectParams.aiSource) && typeof layer.effectParams?.aiFont === 'string') {
        families.add(layer.effectParams.aiFont);
      }
      // Every 'aiCustom' plugin processor instance's own font — separate from the generator's
      // `effectParams.aiFont` above. Missing here left it always rendering in the fallback font:
      // nothing else in the preload pass ever looks at this field.
      for (const inst of layer.processors ?? []) {
        if (inst.type !== 'plugin' || inst.kind !== 'aiCustom') continue;
        const source = typeof inst.params.source === 'string' ? inst.params.source : '';
        const font = inst.params.font;
        if (aiSourceUsesFont(source) && typeof font === 'string') families.add(font);
      }
    }
    for (const inst of this.globalProcessing.processors ?? []) {
      if (inst.type !== 'plugin' || inst.kind !== 'aiCustom') continue;
      const source = typeof inst.params.source === 'string' ? inst.params.source : '';
      const font = inst.params.font;
      if (aiSourceUsesFont(source) && typeof font === 'string') families.add(font);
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
      const gt = resolveGeneratorType(layer);
      if (gt === 'text' || gt === 'subtitles' || layer.text !== undefined) {
        this.textCache.delete(layer.id);
      }
    }

    for (const layer of layers) {
      const gt = resolveGeneratorType(layer);
      if (gt !== 'text' && gt !== 'subtitles') continue;
      if (layer.pulse) continue;
      const renderLayer = gt === 'subtitles'
        ? {
            ...layer,
            text: resolveActiveSubtitleCueText(layer, this.currentTimeSec) ?? '',
            karaokeWords: resolveKaraokeWordStates(layer, this.currentTimeSec),
          }
        : layer;
      this.getOrRenderTextLayer(renderLayer, lw, lh);
    }

    this.requestRender();
  }

  setTransform(t: Partial<EffectTransform>): void {
    this.globalTransform = { ...this.globalTransform, ...t };
    this.requestRender();
  }

  setProcessing(p: ProcessorChainFields): void {
    this.globalProcessing = p;
    prunePluginProcessorCache(this.pluginProcessorCache, this.layers, p.processors);
    // Project-level 'aiCustom' plugin instances' font changes don't go through
    // setLayers()/runPreload() (that only re-runs when the `layers` array itself changes) —
    // ensure them here too, otherwise picking a font keeps rendering in the fallback font until
    // an unrelated layer edit happens to trigger a preload.
    for (const inst of p.processors ?? []) {
      if (inst.type !== 'plugin' || inst.kind !== 'aiCustom') continue;
      const source = typeof inst.params.source === 'string' ? inst.params.source : '';
      const font = inst.params.font;
      if (aiSourceUsesFont(source) && typeof font === 'string') {
        void ensureFont(font).then(() => this.requestRender());
      }
    }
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

  private textCacheKey(layer: TextRenderLayer, lh: number): string {
    return JSON.stringify([
      layer.text,
      layer.textParams ?? {},
      resolveTextFrame(layer.textFrame),
      lh,
      layer.karaokeWords ?? null,
      layer.karaokeHighlightColor ?? null,
    ]);
  }

  private getOrRenderTextLayer(layer: TextRenderLayer, lw: number, lh: number): OffscreenCanvas {
    const key = this.textCacheKey(layer, lh);
    const cached = this.textCache.get(layer.id);
    if (cached && cached.key === key) return cached.canvas;

    const offscreen = new OffscreenCanvas(lw, lh);
    const ctx = offscreen.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    drawText(ctx as unknown as Ctx2D, layer, lw, lh);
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

    // Authoring resolution tracks the actual preview buffer (`previewWidth` in handleResize()
    // already caps this.canvas for perf) instead of a fixed 1920px logical width — otherwise
    // every preview frame composes at 1080p-equivalent and gets stretched up or down to whatever
    // previewWidth/DPR actually calls for, and any Transform zoom compounds that with a second
    // stretch. Mirrors OfflineRenderWorker.ts's matching comment. When cropToDefaultRatio is off,
    // layers compose directly at the preview canvas's own size. When it's on, layers still compose
    // onto a fixed 16:9 frame (the actual output aspect only crops/zooms into it at the final blit
    // below), but that frame's resolution now follows the preview canvas's short side instead of
    // always being 1920x1080.
    const qualityPx = Math.min(this.canvas.width, this.canvas.height);
    const LW = this.cropToDefaultRatio ? Math.round(qualityPx * 16 / 9) : this.canvas.width;
    const scale = this.canvas.width / LW;
    const outLh = Math.round(this.canvas.height / scale);
    const lh = this.cropToDefaultRatio ? qualityPx : outLh;

    // Ensure working canvas exists and matches current logical dimensions.
    // The working canvas accumulates the trail; layers are drawn here WITHOUT
    // the global transform so that all layers composite identically.
    if (!this.workingCanvas || this.workingCanvas.width !== LW || this.workingCanvas.height !== lh) {
      this.workingCanvas = new OffscreenCanvas(LW, lh);
      this.workingCtx = this.workingCanvas.getContext('2d')!;
      this.workingCtx.imageSmoothingQuality = 'high';
    }
    const wCtx = this.workingCtx!;
    if (!this.bufferA || this.bufferA.width !== LW || this.bufferA.height !== lh) {
      this.bufferA = new OffscreenCanvas(LW, lh);
      this.bufferACtx = this.bufferA.getContext('2d')!;
      this.bufferACtx.imageSmoothingQuality = 'high';
    }
    if (!this.bufferB || this.bufferB.width !== LW || this.bufferB.height !== lh) {
      this.bufferB = new OffscreenCanvas(LW, lh);
      this.bufferBCtx = this.bufferB.getContext('2d')!;
      this.bufferBCtx.imageSmoothingQuality = 'high';
    }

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
    // Computed once per frame (not per 'aiCustom' step) — shared fallback palette for any layer/the
    // project scene that has no real palette of its own (image/text/shape/subtitles layers, and the
    // project-level step): the same derived color list the "Палитра цветов" project sidebar section
    // shows, instead of a hardcoded default.
    const projectColorsFallback = collectOrderedUniqueLayerColors(this.layers);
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

      const generatorType = resolveGeneratorType(layer);
      const textRenderLayer: TextRenderLayer = generatorType === 'subtitles'
        ? {
            ...layer,
            text: resolveActiveSubtitleCueText(layer, this.currentTimeSec) ?? '',
            karaokeWords: resolveKaraokeWordStates(layer, this.currentTimeSec),
          }
        : layer;

      // 1. Draw the generator into buffer A — always a fresh, isolated buffer now (migration
      // phase 6), not conditionally the working/warp/postFx canvas depending on which fixed
      // stages happened to be active. Per-generator pulse (image/text's old "builtin" handling)
      // is gone: pulse is now always the generic chain step below, for every generator except
      // shape (see `pulseActive` — shape's own `shapeParams.pulseMode` is a different, unrelated
      // mechanism it keeps doing internally).
      const chain = resolveProcessorChain(layer.processors);
      // A layer whose `transform` step zooms in would otherwise draw into the shared LW×lh buffer
      // and have Transform stretch that already-rasterized content — a real resolution loss, not
      // just the effect-proportions issue generatorResScale() above handles. When `transform` is
      // actually in this layer's chain and its scale zooms in, give this layer's whole chain
      // (generator through the last step) a bigger buffer up front instead, so the zoom draws from
      // real pixels; downscaled back to LW×lh only once, at the final composite below. Bucketed to
      // 0.5 steps and capped at 2x to bound how many distinct sizes bufferScaledA/B reallocate
      // between and how much extra work a zoomed layer costs. Static `transform.scale` only —
      // panZoom/spin (`layerMotion`) is time-varying and not accounted for here.
      let layerScaleUp = 1;
      if (chain.some(inst => inst.type === 'transform')) {
        const t0 = { ...DEFAULT_TRANSFORM, ...(layer.transform ?? {}) };
        const rawScale = Math.max(t0.scale * t0.scaleX, t0.scale * t0.scaleY);
        if (rawScale > 1.1) layerScaleUp = Math.min(2, Math.ceil(rawScale * 2) / 2);
      }
      const layerLW = layerScaleUp > 1 ? Math.round(LW * layerScaleUp) : LW;
      const layerLh = layerScaleUp > 1 ? Math.round(lh * layerScaleUp) : lh;

      let srcCanvas: OffscreenCanvas;
      let srcCtx: OffscreenCanvasRenderingContext2D;
      let dstCanvas: OffscreenCanvas;
      let dstCtx: OffscreenCanvasRenderingContext2D;
      if (layerScaleUp > 1) {
        if (!this.bufferScaledA || this.bufferScaledA.width !== layerLW || this.bufferScaledA.height !== layerLh) {
          this.bufferScaledA = new OffscreenCanvas(layerLW, layerLh);
          this.bufferScaledACtx = this.bufferScaledA.getContext('2d')!;
          this.bufferScaledACtx.imageSmoothingQuality = 'high';
        }
        if (!this.bufferScaledB || this.bufferScaledB.width !== layerLW || this.bufferScaledB.height !== layerLh) {
          this.bufferScaledB = new OffscreenCanvas(layerLW, layerLh);
          this.bufferScaledBCtx = this.bufferScaledB.getContext('2d')!;
          this.bufferScaledBCtx.imageSmoothingQuality = 'high';
        }
        srcCanvas = this.bufferScaledA!; srcCtx = this.bufferScaledACtx!;
        dstCanvas = this.bufferScaledB!; dstCtx = this.bufferScaledBCtx!;
      } else {
        srcCanvas = this.bufferA!; srcCtx = this.bufferACtx!;
        dstCanvas = this.bufferB!; dstCtx = this.bufferBCtx!;
      }
      srcCtx.clearRect(0, 0, layerLW, layerLh);
      srcCtx.save();
      // Normalizes pixel-constant generators (spectrum/effect) against a logical 1080p-equivalent
      // frame — see generatorResScale()'s doc comment. Shape/text/image/3d aren't wrapped: shape
      // already does its own internal Math.min(w,h)/1080 normalization, text/image are
      // fit/fraction-based (no hardcoded px constants), and 3d is a separate Three.js world-space
      // problem this 2D ctx transform can't reach.
      const resScale = generatorResScale(layerLW, layerLh);
      const generatorContentScale = layer.generatorContentScale ?? 1;
      if (generatorType === 'spectrum' && layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        srcCtx.save();
        srcCtx.scale(resScale, resScale);
        applyGeneratorContentScale(srcCtx as unknown as Ctx2D, generatorContentScale, layerLW / resScale, layerLh / resScale);
        renderSpectrum(
          srcCtx as unknown as Ctx2D,
          layerData,
          layerLW / resScale,
          layerLh / resScale,
          palette,
          (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
          layer.spectrumCommon,
          { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [], __resScale: resScale },
          { cache: this.statefulSpectrumCache, layerId: layer.id },
          this.crossingDetectors,
        );
        srcCtx.restore();
      } else if (generatorType === 'shape') {
        drawShape(srcCtx as unknown as Ctx2D, layer, layerLW, layerLh, layerData ?? null);
      } else if (generatorType === '3d') {
        const canvas3d = this.getTest3dCanvas(layer, layerLW, layerLh, layerData ?? null);
        if (canvas3d) srcCtx.drawImage(canvas3d, 0, 0, layerLW, layerLh);
      } else if (generatorType === 'image') {
        const imgSrc = this.getLayerImageSource(layer.id, timestamp);
        if (imgSrc) {
          const { source, natW, natH } = imgSrc;
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(srcCtx as unknown as Ctx2D, layer, layerLW, layerLh, layerData ?? null);
          }
          const { dx, dy, dw, dh } = computeDrawRect(natW, natH, layerLW, layerLh, layer.imageParams?.fit as 'contain' | 'cover' | 'fill' | 'none' | undefined);
          const { px, py } = computeImageClipPanPixelShift(layer, layerLW, layerLh, dx, dy, dw, dh);
          srcCtx.drawImage(source, dx + px, dy + py, dw, dh);
        }
      } else if (generatorType === 'text' || generatorType === 'subtitles' || layer.text !== undefined) {
        srcCtx.drawImage(this.getOrRenderTextLayer(textRenderLayer, layerLW, layerLh), 0, 0);
      } else if (layerData) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams, crossingSources: layer.crossingSources ?? [], __resScale: resScale };
        const tunedData = applySpectrumCommonSettings(
          layerData,
          { ...getEffectSpectrumCommonDefaults(effectName), ...layer.effectSpectrumCommon },
        );
        srcCtx.save();
        srcCtx.scale(resScale, resScale);
        applyGeneratorContentScale(srcCtx as unknown as Ctx2D, generatorContentScale, layerLW / resScale, layerLh / resScale);
        resolveEffectInstanceForDraw(this.statefulEffectCache, layer.id, effectName).draw(
          srcCtx as unknown as Ctx2D,
          tunedData,
          layerLW / resScale,
          layerLh / resScale,
          palette,
          effectParams,
        );
        srcCtx.restore();
      }
      srcCtx.restore();

      // 2. Run this layer's processor chain — default order Crop → Pulse → Warp → Motion →
      // PostFx (migration phase 6, replaces the old pulseAfterWarp/needsPulseCrop/usesBuiltinPulse
      // special-casing: those were fixed interactions between exactly two stages: reordering here
      // reproduces them for free, e.g. Crop-then-Pulse scales the already-cropped buffer around
      // canvas center, same pixels as the old crop+pulse precompose). Each step reads `srcCanvas`
      // and writes `dstCanvas`, then the two swap — 2 buffers suffice for any chain length.
      const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
      const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
      // Pulse pivots on the crop rect's center as it currently sits in the buffer, tracked forward
      // through any `transform` step that ran between Crop and Pulse (the common Crop→Transform→
      // Pulse case), not Crop's raw pre-transform position or the plain buffer center. `layerMotion`/
      // `warp` between them aren't tracked (motion is time-varying, warp is non-linear — not worth
      // the complexity here), so the pivot can still be slightly off if either sits between Crop and
      // Pulse in the chain.
      let pulsePivotX = layerLW / 2, pulsePivotY = layerLh / 2;

      const runStep = (step: (input: CanvasImageSource, output: Ctx2D) => void) => {
        dstCtx.clearRect(0, 0, layerLW, layerLh);
        step(srcCanvas, dstCtx as unknown as Ctx2D);
        const nc = srcCanvas, ncx = srcCtx;
        srcCanvas = dstCanvas; srcCtx = dstCtx;
        dstCanvas = nc; dstCtx = ncx;
      };

      const runProcessorStep = (inst: LayerProcessorInstance) => {
        switch (inst.type) {
          case 'crop':
            pulsePivotX = ((cl + (1 - cr)) / 2) * layerLW;
            pulsePivotY = ((ct + (1 - cb)) / 2) * layerLh;
            runStep((input, output) => cropProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { left: cl, right: cr, top: ct, bottom: cb }));
            break;
          case 'pulse':
            runStep((input, output) => pulseProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { intensity: layer.pulseIntensity ?? 0.3, pivot: { x: pulsePivotX, y: pulsePivotY } }));
            break;
          case 'warp':
            runStep((input, output) => warpProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { warp: layer.warp }));
            break;
          case 'transform': {
            const t = { ...DEFAULT_TRANSFORM, ...(layer.transform ?? {}) };
            ({ x: pulsePivotX, y: pulsePivotY } = transformPoint(pulsePivotX, pulsePivotY, t, layerLW, layerLh));
            runStep((input, output) => transformProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { layer }));
            break;
          }
          case 'layerMotion':
            runStep((input, output) => layerMotionProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { layer }));
            break;
          case 'postFx':
            runStep((input, output) => postFxProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { postFx: layer.postFx }));
            break;
          case 'opacity':
            runStep((input, output) => opacityProcessor.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, { opacity: layer.opacity }));
            break;
          case 'plugin': {
            // Image/text/shape/subtitles layers have no palette concept of their own
            // (resolveLayerPaletteColors returns [] for them) — fall back to the project-wide color
            // list instead of a hardcoded default, same as the project-level step below. Palette/
            // crossingSources are read by 'aiCustom' and by several built-ins too (NeonEdge's glow
            // tint, ChromaticAberration/ZoomBlast/Strobe's reactivity) — passed unconditionally to
            // every plugin instance since resolvePluginProcessorInstance has no per-kind branching.
            const ownColors = resolveLayerPaletteColors(layer);
            const aiPalette = ownColors.length > 0 ? ownColors
              : projectColorsFallback.length > 0 ? projectColorsFallback
              : getPalette('neon');
            const pluginPalette = resolvePluginPalette(inst.params, aiPalette);
            const instance = resolvePluginProcessorInstance(this.pluginProcessorCache, layer.id, inst.kind, inst.id);
            runStep((input, output) => instance.process(input, output, layerLW, layerLh, layerData ?? null, this.currentTimeSec, {
              palette: pluginPalette,
              crossingSources: layer.crossingSources ?? [],
              ...inst.params,
            }));
            break;
          }
        }
      };

      for (const inst of chain) {
        runProcessorStep(inst);
      }

      // 3. Composite the finished chain onto the working canvas — blendMode still applies here,
      // uniformly, since it needs the layers already on this shared canvas (see PostFxProcessor.ts's
      // doc comment). Opacity moved into the chain itself (the 'opacity' step above) — already baked
      // into srcCanvas if present, otherwise this layer never had one and defaults to fully opaque.
      // Explicit destination size (not srcCanvas's own natural size) downscales a `layerScaleUp`
      // buffer back to LW×lh here — the one and only downscale, for zoomed layers.
      wCtx.save();
      wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      wCtx.drawImage(srcCanvas, 0, 0, LW, lh);
      wCtx.restore();
    }

    // 2. Run the project-level processor chain (crop/pulse/warp/transform/motion/postFx) on the
    // fully-composited working canvas — the exact same `ProcessorModule`s and buffer ping-pong as
    // the per-layer chain above, just applied once to the whole scene instead of per-layer.
    // `bufferA`/`bufferB` are free at this point (the per-layer loop is done with them this frame).
    // `transform` (this.globalTransform) is consumed *inside* this chain now, same-size (LW×lh),
    // instead of being combined with the cropToDefaultRatio cover-scale in one blit like before —
    // see the final blit's comment for the one disclosed edge-case difference this causes.
    const gcl = this.globalProcessing.cropLeft ?? 0, gcr = this.globalProcessing.cropRight ?? 0;
    const gct = this.globalProcessing.cropTop ?? 0, gcb = this.globalProcessing.cropBottom ?? 0;
    const globalChain = resolveProcessorChain(this.globalProcessing.processors);
    // See the per-layer loop's matching comment: tracks the crop rect's center forward through any
    // `transform` step before Pulse, instead of pivoting on the raw pre-transform position.
    let globalPulsePivotX = LW / 2, globalPulsePivotY = lh / 2;

    let sceneCanvas: OffscreenCanvas = this.workingCanvas;
    if (globalChain.length > 0) {
      // Never let the global chain's ping-pong land its output back in `workingCanvas` — it's
      // the persistent trail accumulator (survives across frames, only ever meant to be written
      // by the low-alpha fillRect above and the per-layer composite). Swapping straight off
      // `workingCanvas` would do exactly that whenever the chain has an even number of steps
      // (e.g. the common default Transform+Motion pair), baking each frame's rotation/motion
      // permanently into the next frame's trail base and compounding forever. Copy into bufferA
      // first and ping-pong exclusively between bufferA/bufferB instead, both free here (the
      // per-layer loop is done with them this frame).
      this.bufferACtx!.clearRect(0, 0, LW, lh);
      this.bufferACtx!.drawImage(this.workingCanvas, 0, 0);
      let gSrcCanvas: OffscreenCanvas = this.bufferA!;
      let gSrcCtx = this.bufferACtx!;
      let gDstCanvas = this.bufferB!;
      let gDstCtx = this.bufferBCtx!;
      const runGlobalStep = (step: (input: CanvasImageSource, output: Ctx2D) => void) => {
        gDstCtx.clearRect(0, 0, LW, lh);
        step(gSrcCanvas, gDstCtx as unknown as Ctx2D);
        const nc = gSrcCanvas, ncx = gSrcCtx;
        gSrcCanvas = gDstCanvas; gSrcCtx = gDstCtx;
        gDstCanvas = nc; gDstCtx = ncx;
      };
      for (const inst of globalChain) {
        switch (inst.type) {
          case 'crop':
            globalPulsePivotX = ((gcl + (1 - gcr)) / 2) * LW;
            globalPulsePivotY = ((gct + (1 - gcb)) / 2) * lh;
            runGlobalStep((input, output) => cropProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { left: gcl, right: gcr, top: gct, bottom: gcb }));
            break;
          case 'pulse':
            runGlobalStep((input, output) => pulseProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { intensity: this.globalProcessing.pulseIntensity ?? 0.3, pivot: { x: globalPulsePivotX, y: globalPulsePivotY } }));
            break;
          case 'warp':
            runGlobalStep((input, output) => warpProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { warp: this.globalProcessing.warp }));
            break;
          case 'transform':
            ({ x: globalPulsePivotX, y: globalPulsePivotY } = transformPoint(globalPulsePivotX, globalPulsePivotY, this.globalTransform, LW, lh));
            runGlobalStep((input, output) => transformProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { layer: { transform: this.globalTransform } }));
            break;
          case 'layerMotion':
            runGlobalStep((input, output) => layerMotionProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { layer: this.globalProcessing }));
            break;
          case 'postFx':
            runGlobalStep((input, output) => postFxProcessor.process(input, output, LW, lh, data, this.currentTimeSec, { postFx: this.globalProcessing.postFx }));
            break;
          case 'plugin': {
            const instance = resolvePluginProcessorInstance(this.pluginProcessorCache, PROJECT_PLUGIN_SCOPE, inst.kind, inst.id);
            const aiPalette = projectColorsFallback.length > 0 ? projectColorsFallback : getPalette('neon');
            const pluginPalette = resolvePluginPalette(inst.params, aiPalette);
            runGlobalStep((input, output) => instance.process(input, output, LW, lh, data, this.currentTimeSec, {
              palette: pluginPalette,
              crossingSources: [],
              ...inst.params,
            }));
            break;
          }
        }
      }
      sceneCanvas = gSrcCanvas;
    }

    // 3. Blit the (possibly processed) scene onto the display canvas. `coverScale` only resizes
    // the fixed-16:9 authoring frame into a differently-shaped actual output (cropToDefaultRatio)
    // — a pure uniform scale, so it's a no-op (`coverScale === 1`) whenever `lh === outLh` (i.e.
    // cropToDefaultRatio is off). Disclosed edge case vs. the old single combined blit: today's
    // manual offsetX/offsetY (in the "Transform" step above) reads as a percentage of the *scene's*
    // own half-width/height (LW×lh) rather than the *final output's* (LW×outLh) — identical result
    // unless cropToDefaultRatio is on AND offsetY is nonzero AND the output aspect actually differs
    // from 16:9, in which case the vertical offset now reads relative to the fixed 1080 authoring
    // height instead of the true export height. Clear first so previous frame content doesn't
    // bleed (trail lives on workingCanvas).
    this.ctx.save();
    this.ctx.scale(scale, scale);
    this.ctx.clearRect(0, 0, LW, outLh);
    const coverScale = Math.max(1, outLh / lh);
    applyTransform(this.ctx as unknown as Ctx2D, { ...DEFAULT_TRANSFORM, scale: coverScale }, LW, outLh, LW, lh);
    this.ctx.drawImage(sceneCanvas, 0, 0);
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

    // Buffer resolution is forced to previewWidth outright (same fixed-target approach as
    // export's RESOLUTION_DIMENSIONS) instead of being capped by the panel's actual on-screen
    // CSS size * devicePixelRatio — so the quality dropdown always renders at the chosen
    // resolution, even in a preview panel too small on screen to display the extra detail.
    const bufW = Math.max(1, Math.floor(this.previewWidth));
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

    // Fallback: render a synthetic static frame. Rendered at a fixed 1920-wide "authoring"
    // resolution (independent of drawFrame()'s own, now preview-canvas-tracking LW — see its
    // comment) — not the small thumbnail's own pixel size — so effects with absolute-pixel
    // params (e.g. HeartPulseEffect's `minSize`)
    // keep the same on-screen proportions as the live preview, then get downscaled at the very
    // end; rendering generators straight at thumbnail size made such params comically oversized.
    // Also runs each layer's real processor chain (resolveProcessorChain + the same
    // ProcessorModule singletons drawFrame() uses) instead of only `applyLayerTransform`, so
    // crop/pulse/warp/layerMotion/postFx aren't silently missing from the cover whenever this
    // fallback (vs. the exact-frame-downscale fast path above) is the one that runs.
    const { w: MID_W, h: MID_H } = this.cropToDefaultRatio ? thumbnailPixelsForAspect('16:9') : { w: THUMB_W, h: THUMB_H };
    const RENDER_W = 1920;
    const RENDER_H = Math.max(1, Math.round(RENDER_W * MID_H / MID_W));

    const scene = new OffscreenCanvas(RENDER_W, RENDER_H);
    const sceneCtx = scene.getContext('2d')!;
    const data = makeStaticVisualPreviewAudioData();
    sceneCtx.fillStyle = this.backgroundColor;
    sceneCtx.fillRect(0, 0, RENDER_W, RENDER_H);

    const genA = new OffscreenCanvas(RENDER_W, RENDER_H);
    const genACtx = genA.getContext('2d')!;
    const genB = new OffscreenCanvas(RENDER_W, RENDER_H);
    const genBCtx = genB.getContext('2d')!;

    for (const layer of this.layers) {
      if (layer.visible === false || layer.opacity === 0) continue;

      let srcCanvas: OffscreenCanvas = genA;
      let srcCtx = genACtx;
      let dstCanvas: OffscreenCanvas = genB;
      let dstCtx = genBCtx;
      srcCtx.clearRect(0, 0, RENDER_W, RENDER_H);
      srcCtx.save();

      const thumbGeneratorType = resolveGeneratorType(layer);
      if (thumbGeneratorType === 'shape') {
        drawShape(srcCtx as unknown as Ctx2D, layer, RENDER_W, RENDER_H, data);
      } else if (thumbGeneratorType === 'spectrum') {
        const palette = layer.palette === 'custom' && layer.customPalette?.length
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        renderSpectrum(
          srcCtx as unknown as Ctx2D,
          data,
          RENDER_W,
          RENDER_H,
          palette,
          (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle,
          layer.spectrumCommon,
          { ...(layer.spectrumParams ?? {}), crossingSources: layer.crossingSources ?? [] },
          { cache: this.statefulSpectrumCache, layerId: layer.id },
          this.crossingDetectors,
        );
      } else if (thumbGeneratorType === '3d') {
        const canvas3d = this.getTest3dCanvas(layer, RENDER_W, RENDER_H, data);
        if (canvas3d) srcCtx.drawImage(canvas3d, 0, 0, RENDER_W, RENDER_H);
      } else if (thumbGeneratorType === 'image') {
        const imgSrc = this.getLayerImageSource(layer.id, performance.now());
        if (imgSrc) {
          const { source, natW, natH } = imgSrc;
          if (isImageClipMaskActive(layer)) {
            applyImageShapeClip(srcCtx as unknown as Ctx2D, layer, RENDER_W, RENDER_H, data);
          }
          const { dx, dy, dw, dh } = computeDrawRect(natW, natH, RENDER_W, RENDER_H, layer.imageParams?.fit as 'contain' | 'cover' | 'fill' | 'none' | undefined);
          const { px, py } = computeImageClipPanPixelShift(layer, RENDER_W, RENDER_H, dx, dy, dw, dh);
          srcCtx.drawImage(source, dx + px, dy + py, dw, dh);
        }
      } else if (thumbGeneratorType === 'subtitles') {
        drawText(srcCtx as unknown as Ctx2D, { ...layer, text: layer.cues?.[0]?.text ?? '' }, RENDER_W, RENDER_H);
      } else if (thumbGeneratorType === 'text' || layer.text !== undefined) {
        drawText(srcCtx as unknown as Ctx2D, layer, RENDER_W, RENDER_H);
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
          srcCtx as unknown as Ctx2D,
          tunedData,
          RENDER_W,
          RENDER_H,
          palette,
          effectParams,
        );
      }
      srcCtx.restore();

      const chain = resolveProcessorChain(layer.processors);
      const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
      const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
      let pulsePivotX = RENDER_W / 2, pulsePivotY = RENDER_H / 2;

      const runStep = (step: (input: CanvasImageSource, output: Ctx2D) => void) => {
        dstCtx.clearRect(0, 0, RENDER_W, RENDER_H);
        step(srcCanvas, dstCtx as unknown as Ctx2D);
        const nc = srcCanvas, ncx = srcCtx;
        srcCanvas = dstCanvas; srcCtx = dstCtx;
        dstCanvas = nc; dstCtx = ncx;
      };

      for (const inst of chain) {
        switch (inst.type) {
          case 'crop':
            pulsePivotX = ((cl + (1 - cr)) / 2) * RENDER_W;
            pulsePivotY = ((ct + (1 - cb)) / 2) * RENDER_H;
            runStep((input, output) => cropProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { left: cl, right: cr, top: ct, bottom: cb }));
            break;
          case 'pulse':
            runStep((input, output) => pulseProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { intensity: layer.pulseIntensity ?? 0.3, pivot: { x: pulsePivotX, y: pulsePivotY } }));
            break;
          case 'warp':
            runStep((input, output) => warpProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { warp: layer.warp }));
            break;
          case 'transform':
            runStep((input, output) => transformProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { layer }));
            break;
          case 'layerMotion':
            runStep((input, output) => layerMotionProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { layer }));
            break;
          case 'postFx':
            runStep((input, output) => postFxProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { postFx: layer.postFx }));
            break;
          case 'opacity':
            runStep((input, output) => opacityProcessor.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, { opacity: layer.opacity }));
            break;
          case 'plugin': {
            const aiPalette = layer.palette === 'custom' && layer.customPalette?.length
              ? layer.customPalette
              : getPalette(layer.palette ?? 'neon');
            const pluginPalette = resolvePluginPalette(inst.params, aiPalette);
            const instance = resolvePluginProcessorInstance(this.pluginProcessorCache, layer.id, inst.kind, inst.id);
            runStep((input, output) => instance.process(input, output, RENDER_W, RENDER_H, data, this.currentTimeSec, {
              palette: pluginPalette,
              crossingSources: layer.crossingSources ?? [],
              ...inst.params,
            }));
            break;
          }
        }
      }

      sceneCtx.save();
      sceneCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      sceneCtx.drawImage(srcCanvas, 0, 0);
      sceneCtx.restore();
    }

    tCtx.save();
    const coverScale = this.cropToDefaultRatio
      ? Math.max(THUMB_W / RENDER_W, THUMB_H / RENDER_H)
      : THUMB_W / RENDER_W; // RENDER_W×RENDER_H's aspect always matches THUMB_W×THUMB_H's exactly here
    const blitTransform = { ...this.globalTransform, scale: this.globalTransform.scale * coverScale };
    applyTransform(tCtx as unknown as Ctx2D, blitTransform, THUMB_W, THUMB_H, RENDER_W, RENDER_H);
    tCtx.drawImage(scene, 0, 0);
    tCtx.restore();
    return thumb.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
  }

  destroy(): void {
    this.stop();
    this.resizeObserver.disconnect();
    this.imageCache.clear();
    this.textCache.clear();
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

