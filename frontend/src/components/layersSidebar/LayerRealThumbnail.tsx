import { useEffect, useMemo, useRef, useState } from 'react';
import type { Layer } from '../../api/client.js';
import { getPalette, DEFAULT_PALETTE } from '../../visualizer/palettes.js';
import { makeStaticVisualPreviewAudioData } from '../../visualizer/previewFakeAudio.js';
import {
  makeVisualPreviewAudioData,
  VISUAL_PREVIEW_SENSITIVITY,
  VISUAL_PREVIEW_STATIC_T,
  type PreviewAudioBias,
} from '../../visualizer/previewFakeAudio.js';
import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import {
  createEffectInstance,
  EFFECT_REGISTRY,
  effectUsesSpectrum,
  getEffectDefaults,
  getEffectSpectrumCommonDefaults,
  type EffectName,
} from '@shared/effects/registry.js';
import {
  createSpectrumRenderer,
  DEFAULT_SPECTRUM_STYLE,
  getSpectrumDefaults,
  getSpectrumStyleCommonDefaults,
  SPECTRUM_REGISTRY,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import {
  DEFAULT_THREE_D_EFFECT,
  getThreeDEffectDefaults,
  THREE_D_REGISTRY,
  type ThreeDEffectName,
} from '../../visualizer/threeDEffects/registry.js';
import { ThreeDPreviewRenderer } from '../../visualizer/threeDPreviewRenderer.js';
import {
  applyImageShapeClip,
  applyLayerTransform,
  applySpectrumCommonSettings,
  buildLayerPostFxFilter,
  computeDrawRect,
  computeImageClipPanPixelShift,
  drawShape,
  drawText,
  drawWarpedCanvas,
  isImageClipMaskActive,
  isLayerWarpActive,
  scaleAudioData,
} from '@shared/renderUtils.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import type { LayerGeneratorType } from '@shared/modules/types.js';

const THUMB_W = 320;
const THUMB_H = 180;

/** Effects whose layout only settles in after a few frames (spawns/reseeds sparse elements). */
const SPARSE_WARMUP_EFFECTS = new Set(['randomshapes', 'laserbeams', 'paletteblink']);
const WARMUP_STEP_SEC = 1 / 24;

type ThumbnailRenderer = {
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: Record<string, unknown>): void;
};

function createScratchCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  return canvas;
}

function resolveLayerPalette(layer: Layer): string[] {
  if (layer.palette === 'custom' && layer.customPalette?.length) return layer.customPalette;
  return getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE));
}

function applyCropClip(ctx: CanvasRenderingContext2D, layer: Layer): void {
  const cl = layer.cropLeft ?? 0;
  const cr = layer.cropRight ?? 0;
  const ct = layer.cropTop ?? 0;
  const cb = layer.cropBottom ?? 0;
  if (cl <= 0 && cr <= 0 && ct <= 0 && cb <= 0) return;
  ctx.beginPath();
  ctx.rect(cl * THUMB_W, ct * THUMB_H, (1 - cl - cr) * THUMB_W, (1 - ct - cb) * THUMB_H);
  ctx.clip();
}

/** How many frames to warm the generator up for before the thumbnail is considered settled. */
function thumbnailFrameCount(gt: LayerGeneratorType, layer: Layer): number {
  if (gt === '3d') return 24; // three.js loads lazily; the first several draw() calls are no-ops.
  if (gt === 'effect' && SPARSE_WARMUP_EFFECTS.has(layer.effect ?? '')) return 24;
  return 1;
}

function createThumbnailRenderer(gt: LayerGeneratorType, layer: Layer): ThumbnailRenderer | null {
  if (gt === 'effect') {
    const effectName = (layer.effect ?? 'waveform') as EffectName;
    return createEffectInstance(effectName, `layer-thumbnail:${layer.id}:${effectName}`);
  }
  if (gt === 'spectrum') {
    const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
    return createSpectrumRenderer(style);
  }
  if (gt === '3d') {
    const threeDEffect = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
    return new ThreeDPreviewRenderer(threeDEffect);
  }
  return null;
}

function makeFrameAudioData(bias: PreviewAudioBias, frameIndex: number, sensitivity: number): AudioData {
  const raw = makeVisualPreviewAudioData(VISUAL_PREVIEW_STATIC_T + frameIndex * WARMUP_STEP_SEC, bias);
  return sensitivity === 1 ? raw : scaleAudioData(raw, sensitivity);
}

export default function LayerRealThumbnail({ layer }: { layer: Layer }) {
  return <LayerThumbnailCanvas layer={layer} />;
}

function LayerThumbnailCanvas({ layer }: { layer: Layer }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<{ url: string; image: HTMLImageElement; loaded: boolean } | null>(null);
  const layerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const warpCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const demoAudioData = useMemo(() => makeStaticVisualPreviewAudioData(), []);
  const palette = useMemo(() => resolveLayerPalette(layer), [layer]);
  const [canvasHasImage, setCanvasHasImage] = useState(resolveGeneratorType(layer) !== 'image');

  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    const gt = resolveGeneratorType(layer);
    let imageReady = gt !== 'image';

    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    setCanvasHasImage(gt !== 'image');

    const renderer = createThumbnailRenderer(gt, layer);
    const frameCount = thumbnailFrameCount(gt, layer);
    let frameIndex = 0;

    const layerImageDataUrl = layer.imageParams?.imageDataUrl as string | undefined;
    if (gt === 'image' && layerImageDataUrl) {
      const cached = imageRef.current;
      if (cached?.url === layerImageDataUrl && cached.loaded) {
        imageReady = true;
        setCanvasHasImage(true);
      } else {
        const image = new Image();
        imageRef.current = { url: layerImageDataUrl, image, loaded: false };
        const markLoaded = () => {
          const entry = imageRef.current;
          if (!cancelled && entry && entry.url === layerImageDataUrl) {
            entry.loaded = true;
            imageReady = true;
            setCanvasHasImage(true);
            scheduleDraw();
          }
        };
        image.onload = markLoaded;
        image.onerror = () => {
          const entry = imageRef.current;
          if (entry && entry.url === layerImageDataUrl) entry.loaded = false;
          scheduleDraw();
        };
        image.src = layerImageDataUrl;
        if (image.complete && image.naturalWidth > 0) {
          markLoaded();
        } else {
          void image.decode?.().then(markLoaded).catch(() => {});
        }
      }
    } else if (gt !== 'image') {
      imageRef.current = null;
    }

    function scheduleDraw() {
      if (cancelled) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(draw);
    }

    function drawLayerContents(ctx: CanvasRenderingContext2D) {
      const c = ctx as unknown as Ctx2D;
      if (gt === 'shape') {
        drawShape(c, layer, THUMB_W, THUMB_H, demoAudioData);
        return;
      }

      if (gt === 'image') {
        const entry = imageRef.current;
        if (!imageReady || !entry?.loaded || !entry.image.complete || entry.image.naturalWidth <= 0) return;
        if (isImageClipMaskActive(layer)) {
          applyImageShapeClip(c, layer, THUMB_W, THUMB_H, demoAudioData);
        }
        const { dx, dy, dw, dh } = computeDrawRect(
          entry.image.naturalWidth,
          entry.image.naturalHeight,
          THUMB_W,
          THUMB_H,
          (layer.imageParams?.fit as 'contain' | 'cover' | 'fill' | 'none' | undefined) ?? 'contain',
        );
        const { px, py } = computeImageClipPanPixelShift(layer, THUMB_W, THUMB_H, dx, dy, dw, dh);
        ctx.drawImage(entry.image, dx + px, dy + py, dw, dh);
        return;
      }

      if (gt === 'text' || layer.text !== undefined) {
        drawText(c, layer, THUMB_W, THUMB_H);
        return;
      }

      if (gt === 'subtitles') {
        drawText(c, { ...layer, text: layer.cues?.[0]?.text ?? '' }, THUMB_W, THUMB_H);
        return;
      }

      if (gt === 'effect' && renderer) {
        const effectName = (layer.effect ?? 'waveform') as EffectName;
        const effectParams = { ...getEffectDefaults(effectName), ...(layer.effectParams ?? {}) };
        const bias = EFFECT_REGISTRY[effectName].audioBias;
        let data = makeFrameAudioData(bias, frameIndex, VISUAL_PREVIEW_SENSITIVITY);
        if (effectUsesSpectrum(effectName)) {
          const common = { ...getEffectSpectrumCommonDefaults(effectName), ...(layer.effectSpectrumCommon ?? {}) };
          data = applySpectrumCommonSettings(data, common);
        }
        renderer.draw(c, data, THUMB_W, THUMB_H, palette, effectParams);
        return;
      }

      if (gt === 'spectrum' && renderer) {
        const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
        const spectrumParams = {
          ...getSpectrumStyleCommonDefaults(style),
          ...(layer.spectrumCommon ?? {}),
          ...getSpectrumDefaults(style),
          ...(layer.spectrumParams ?? {}),
        };
        const bias = SPECTRUM_REGISTRY[style].audioBias;
        const data = makeFrameAudioData(bias, frameIndex, 6);
        renderer.draw(c, data, THUMB_W, THUMB_H, palette, spectrumParams);
        return;
      }

      if (gt === '3d' && renderer) {
        const threeDEffect = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
        const threeDParams = { ...getThreeDEffectDefaults(threeDEffect), ...(layer.threeDParams ?? {}) };
        const bias = THREE_D_REGISTRY[threeDEffect].audioBias;
        const data = makeFrameAudioData(bias, frameIndex, VISUAL_PREVIEW_SENSITIVITY);
        renderer.draw(c, data, THUMB_W, THUMB_H, palette, threeDParams);
      }
    }

    function draw() {
      rafId = null;
      if (cancelled) return;

      const targetCanvas = canvasRef.current;
      if (!targetCanvas) return;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, THUMB_W, THUMB_H);
      const bg = ctx.createLinearGradient(0, 0, THUMB_W, THUMB_H);
      bg.addColorStop(0, '#05070d');
      bg.addColorStop(1, '#141820');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, THUMB_W, THUMB_H);

      const layerCanvas = layerCanvasRef.current ?? createScratchCanvas();
      layerCanvasRef.current = layerCanvas;
      const layerCtx = layerCanvas.getContext('2d');
      if (!layerCtx) return;

      layerCtx.setTransform(1, 0, 0, 1, 0, 0);
      layerCtx.clearRect(0, 0, THUMB_W, THUMB_H);

      const warpActive = isLayerWarpActive(layer.warp);
      const renderCanvas = warpActive ? (warpCanvasRef.current ?? createScratchCanvas()) : layerCanvas;
      if (warpActive) warpCanvasRef.current = renderCanvas;
      const renderCtx = renderCanvas.getContext('2d');
      if (!renderCtx) return;

      renderCtx.setTransform(1, 0, 0, 1, 0, 0);
      if (warpActive) renderCtx.clearRect(0, 0, THUMB_W, THUMB_H);
      renderCtx.save();
      if (!warpActive) applyLayerTransform(renderCtx as unknown as Ctx2D, layer, THUMB_W, THUMB_H, 0);
      applyCropClip(renderCtx, layer);
      drawLayerContents(renderCtx);
      renderCtx.restore();

      if (warpActive) {
        layerCtx.save();
        applyLayerTransform(layerCtx as unknown as Ctx2D, layer, THUMB_W, THUMB_H, 0);
        drawWarpedCanvas(layerCtx as unknown as Ctx2D, renderCanvas, layer.warp, THUMB_W, THUMB_H);
        layerCtx.restore();
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
      ctx.filter = buildLayerPostFxFilter(layer) ?? 'none';
      ctx.drawImage(layerCanvas, 0, 0);
      ctx.filter = 'none';
      ctx.restore();

      if (frameIndex < frameCount - 1) {
        frameIndex += 1;
        rafId = requestAnimationFrame(draw);
      }
    }

    scheduleDraw();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [demoAudioData, palette, layer]);

  return (
    <div className="layer-real-thumbnail" aria-hidden="true">
      {resolveGeneratorType(layer) === 'image' && typeof layer.imageParams?.imageDataUrl === 'string' && !canvasHasImage && (
        <img
          src={layer.imageParams.imageDataUrl}
          alt=""
          className="layer-real-thumbnail-img"
          draggable={false}
        />
      )}
      <canvas ref={canvasRef} className="layer-real-thumbnail-canvas" />
    </div>
  );
}
