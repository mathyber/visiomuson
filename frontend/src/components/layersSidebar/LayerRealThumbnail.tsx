import { useEffect, useMemo, useRef, useState } from 'react';
import type { Layer } from '../../api/client.js';
import { getPalette, DEFAULT_PALETTE } from '../../visualizer/palettes.js';
import { makeStaticVisualPreviewAudioData } from '../../visualizer/previewFakeAudio.js';
import VisualPickerPreviewCanvas from '../VisualPickerPreviewCanvas.js';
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
  resolveLayerOpacity,
  resolveLayerPostFx,
  generatorResScale,
} from '@shared/renderUtils.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

const THUMB_W = 320;
const THUMB_H = 180;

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

export default function LayerRealThumbnail({ layer }: { layer: Layer }) {
  const gt = resolveGeneratorType(layer);
  if (gt === 'spectrum' || gt === '3d' || gt === 'effect') {
    return <PickerLayerThumbnail layer={layer} />;
  }
  return <StaticLayerThumbnail layer={layer} />;
}

function PickerLayerThumbnail({ layer }: { layer: Layer }) {
  const palette = useMemo(() => resolveLayerPalette(layer), [layer]);

  if (resolveGeneratorType(layer) === 'spectrum') {
    const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
    const spectrumParams = {
      ...getSpectrumStyleCommonDefaults(style),
      ...(layer.spectrumCommon ?? {}),
      ...getSpectrumDefaults(style),
      ...(layer.spectrumParams ?? {}),
    };
    return (
      <div className="layer-real-thumbnail" aria-hidden="true">
        <VisualPickerPreviewCanvas
          item={style}
          palette={palette}
          bias={SPECTRUM_REGISTRY[style].audioBias}
          createRenderer={createSpectrumRenderer}
          width={THUMB_W}
          height={THUMB_H}
          sensitivity={6}
          rendererParams={spectrumParams}
          className="layer-real-thumbnail-canvas"
        />
      </div>
    );
  }

  if (resolveGeneratorType(layer) === '3d') {
    const threeDEffect = (layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
    const threeDParams = { ...getThreeDEffectDefaults(threeDEffect), ...(layer.threeDParams ?? {}) };
    return (
      <div className="layer-real-thumbnail" aria-hidden="true">
        <VisualPickerPreviewCanvas
          item={threeDEffect}
          palette={palette}
          bias={THREE_D_REGISTRY[threeDEffect].audioBias}
          createRenderer={(name) => new ThreeDPreviewRenderer(name)}
          width={THUMB_W}
          height={THUMB_H}
          // Always warm up: the WebGL renderer needs a moment to lazy-load three.js before it can draw.
          staticFrameCount={24}
          staticFrameStepSec={1 / 24}
          rendererParams={threeDParams}
          className="layer-real-thumbnail-canvas"
        />
      </div>
    );
  }

  const effectName = (layer.effect ?? 'waveform') as EffectName;
  const needsSparsePreviewWarmup = effectName === 'randomshapes' || effectName === 'laserbeams' || effectName === 'paletteblink';
  const effectParams = {
    ...getEffectDefaults(effectName),
    ...(layer.effectParams ?? {}),
  };
  const effectSpectrumCommon = effectUsesSpectrum(effectName)
    ? {
      ...getEffectSpectrumCommonDefaults(effectName),
      ...(layer.effectSpectrumCommon ?? {}),
    }
    : null;
  return (
    <div className="layer-real-thumbnail" aria-hidden="true">
      <VisualPickerPreviewCanvas
        item={effectName}
        palette={palette}
        bias={EFFECT_REGISTRY[effectName].audioBias}
        createRenderer={(name) => createEffectInstance(name, `layer-thumbnail:${layer.id}:${name}`)}
        width={THUMB_W}
        height={THUMB_H}
        staticFrameCount={needsSparsePreviewWarmup ? 24 : 1}
        staticFrameStepSec={1 / 24}
        rendererParams={effectParams}
        transformAudioData={effectSpectrumCommon
          ? (data) => applySpectrumCommonSettings(data, effectSpectrumCommon)
          : undefined}
        className="layer-real-thumbnail-canvas"
      />
    </div>
  );
}

function StaticLayerThumbnail({ layer }: { layer: Layer }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<{ url: string; image: HTMLImageElement; loaded: boolean } | null>(null);
  const layerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const warpCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const demoAudioData = useMemo(() => makeStaticVisualPreviewAudioData(), []);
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
      ctx.globalAlpha = Math.max(0, Math.min(1, resolveLayerOpacity(layer)));
      ctx.filter = buildLayerPostFxFilter({ postFx: resolveLayerPostFx(layer) }, generatorResScale(THUMB_W, THUMB_H)) ?? 'none';
      ctx.drawImage(layerCanvas, 0, 0);
      ctx.filter = 'none';
      ctx.restore();
    }

    scheduleDraw();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [demoAudioData, layer]);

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
