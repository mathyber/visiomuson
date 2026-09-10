import { useCallback, useEffect, useRef, useState } from 'react';
import type { Layer } from '../api/client.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { parseRatio } from './CanvasArea.js';
import { useT } from '../i18n/index.js';
import {
  computeLayerSpinRotationDeg,
  getImageClipMaskSingleCellNormRect,
  resolveLayerWarp,
  resolveTextFrame,
  type LayerWarpCornerKey,
} from '@shared/renderUtils.js';
import {
  SNAP_PX,
  buildHorizontalSnapGuides,
  buildVerticalSnapGuides,
  pickBestSnapFromPositions,
  textFrameBoundsOverlay,
} from './layerOverlaySnap.js';
import { ensureProcessorEnabled, resolveProcessorChain } from '@shared/modules/resolveProcessorChain.js';

type ImageClipResizeMode = 'br' | 'tl' | 'tr' | 'bl' | 'e' | 'w' | 'n' | 's';

interface Props {
  layer: Layer;
  /** All project layers for smart guides (crop + text boxes). */
  allLayers?: Layer[];
  canvasSize: { width: number; height: number };
  aspectRatio: string;
  cropToDefaultRatio?: boolean;
  globalTransform: EffectTransform;
  /** For aligning handles with animated layer spin (same clock as the visualizer). */
  getPlaybackTimeSec?: () => number;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  onLayerChange: (patch: Partial<Layer>) => void;
}

export default function LayerOverlay({
  layer,
  allLayers = [],
  canvasSize,
  aspectRatio,
  cropToDefaultRatio,
  globalTransform,
  getPlaybackTimeSec,
  onTransformChange,
  onLayerChange,
}: Props) {
  const { t } = useT();
  const tr = layer.transform ?? DEFAULT_TRANSFORM;
  const [, spinRafTick] = useState(0);
  useEffect(() => {
    if (!layer.spin) return;
    let id = 0;
    const loop = () => {
      spinRafTick(x => x + 1);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [layer.spin]);
  const playbackT = getPlaybackTimeSec?.() ?? 0;
  const spinDeg = computeLayerSpinRotationDeg(layer, playbackT);
  const displayRotation = tr.rotation + spinDeg;
  const gt = globalTransform;
  // When cropToDefaultRatio is on, layers are always authored against a fixed 16:9
  // frame — the real aspect ratio only crops/zooms into it (see the coverScale below).
  const [rW, rH] = cropToDefaultRatio ? [16, 9] : parseRatio(aspectRatio) ?? [16, 9];

  const LW = 1920;
  const lh = Math.round(LW * rH / rW);
  const scaleF = canvasSize.width / LW;

  const ox = (tr.offsetX / 100) * (LW / 2);
  const oy = (tr.offsetY / 100) * (lh / 2);
  const sx = Math.abs(tr.scale * tr.scaleX);
  const sy = Math.abs(tr.scale * tr.scaleY);

  const cx = (LW / 2 + ox) * scaleF;
  const cy = (lh / 2 + oy) * scaleF;
  const elW = sx * canvasSize.width;
  const elH = sy * canvasSize.height;
  const boxLeft = cx - elW / 2;
  const boxTop = cy - elH / 2;

  const cl = layer.cropLeft ?? 0;
  const cr = layer.cropRight ?? 0;
  const ct = layer.cropTop ?? 0;
  const cb = layer.cropBottom ?? 0;
  const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
  const cropL = cl * elW;
  const cropT = ct * elH;
  const cropW = (1 - cl - cr) * elW;
  const cropH = (1 - ct - cb) * elH;
  const mirrorSignX = tr.mirrorX ? -1 : 1;
  const mirrorSignY = tr.mirrorY ? -1 : 1;
  const cropCenterLocalX = tr.mirrorX ? elW - (cropL + cropW / 2) : cropL + cropW / 2;
  const cropCenterLocalY = tr.mirrorY ? elH - (cropT + cropH / 2) : cropT + cropH / 2;

  const isTextLayer = (() => { const gt = resolveGeneratorType(layer); return gt === 'text' || gt === 'subtitles' || layer.text !== undefined; })();
  const textFrameResolved = isTextLayer ? resolveTextFrame(layer.textFrame) : null;
  const TF_MIN = 0.03;
  /** Min normalized width/height for image clip mask overlay (matches sidebar floor ~1 geometry unit). */
  const IC_MASK_N_MIN = 0.03;
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const warp = resolveLayerWarp(layer.warp);
  const warpActive = warp.enabled;

  // `CropProcessor` always clips a plain axis-aligned rectangle out of whatever buffer it
  // currently receives — it has no idea a rotation happened before it. So the crop box only
  // rotates/moves together with the layer's local (elW×elH) box when `crop` runs *before*
  // `transform` in the resolved chain (the classic default) — the whole cropped result then gets
  // carried along by that later rotation. When `transform` runs first instead, Crop clips a
  // straight rectangle out of the already-transformed canvas, so its true on-canvas position is a
  // plain axis-aligned rect in full LW×lh space, not something that rotates with the layer box.
  // Defaults to `true` (today's behavior) whenever either step is absent from the chain, since
  // there's then no reordering to account for. Warp/Motion between Crop and Transform aren't
  // accounted for here (same scoping as PulseProcessor's pivot-tracking) — an edge case, not
  // worth the added complexity for an editor overlay.
  const chain = resolveProcessorChain(layer.processors);
  const cropIdxInChain = chain.findIndex(inst => inst.type === 'crop');
  const transformIdxInChain = chain.findIndex(inst => inst.type === 'transform');
  const cropRotatesWithTransform = cropIdxInChain === -1 || transformIdxInChain === -1 || cropIdxInChain < transformIdxInChain;
  const axisCropL = cl * LW * scaleF;
  const axisCropT = ct * lh * scaleF;
  const axisCropW = (1 - cl - cr) * LW * scaleF;
  const axisCropH = (1 - ct - cb) * lh * scaleF;
  // Move/scale/rotate handles sit at the cropped local bounds when Crop precedes Transform (the
  // crop moves/rotates together with it), or the full un-cropped box when Transform runs first
  // (nothing's cropped yet at the point Transform acts).
  const moveBoxL = cropRotatesWithTransform ? cropL : 0;
  const moveBoxT = cropRotatesWithTransform ? cropT : 0;
  const moveBoxW = cropRotatesWithTransform ? cropW : elW;
  const moveBoxH = cropRotatesWithTransform ? cropH : elH;

  const handleMovePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ processors: ensureProcessorEnabled(layer.processors, 'transform') });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startOffX = tr.offsetX;
    const startOffY = tr.offsetY;
    const w = canvasSize.width;
    const h = canvasSize.height;
    const snapLayers = allLayers.length > 0 ? allLayers : [layer];
    const guidesX = buildVerticalSnapGuides(snapLayers, w, h, LW, lh);
    const guidesY = buildHorizontalSnapGuides(snapLayers, w, h, LW, lh);
    const dOffPerCropX = (scaleF * LW) / 200;
    const dOffPerCropY = (scaleF * lh) / 200;

    const onMove = (ev: PointerEvent) => {
      // Precision drag: hold Shift to move at 1/10 speed for pixel-level adjustments.
      const precision = ev.shiftKey ? 0.1 : 1;
      let nextOffX = startOffX + ((ev.clientX - startX) * precision * 200) / w;
      let nextOffY = startOffY + ((ev.clientY - startY) * precision * 200) / h;

      const nextOx = (nextOffX / 100) * (LW / 2);
      const nextOy = (nextOffY / 100) * (lh / 2);
      const nextCx = (LW / 2 + nextOx) * scaleF;
      const nextCy = (lh / 2 + nextOy) * scaleF;
      const nextBoxLeft = nextCx - elW / 2;
      const nextBoxTop = nextCy - elH / 2;
      const cropCenterX = nextBoxLeft + cropCenterLocalX;
      const cropCenterY = nextBoxTop + cropCenterLocalY;
      const cropVisLeftLocal = tr.mirrorX ? elW - cropL - cropW : cropL;
      const cropVisRightLocal = tr.mirrorX ? elW - cropL : cropL + cropW;
      const cropVisTopLocal = tr.mirrorY ? elH - cropT - cropH : cropT;
      const cropVisBotLocal = tr.mirrorY ? elH - cropT : cropT + cropH;
      const cropLeftX = nextBoxLeft + cropVisLeftLocal;
      const cropRightX = nextBoxLeft + cropVisRightLocal;
      const cropTopY = nextBoxTop + cropVisTopLocal;
      const cropBottomY = nextBoxTop + cropVisBotLocal;

      const spx = pickBestSnapFromPositions(
        [cropCenterX, cropLeftX, cropRightX],
        guidesX,
        SNAP_PX,
        adj => adj / dOffPerCropX,
      );
      const spy = pickBestSnapFromPositions(
        [cropCenterY, cropTopY, cropBottomY],
        guidesY,
        SNAP_PX,
        adj => adj / dOffPerCropY,
      );
      if (spx.controlDelta !== 0) nextOffX += spx.controlDelta;
      if (spy.controlDelta !== 0) nextOffY += spy.controlDelta;
      setSnapGuideX(spx.guideAt);
      setSnapGuideY(spy.guideAt);

      onTransformChange({ offsetX: nextOffX, offsetY: nextOffY });
    };
    const onUp = () => {
      setSnapGuideX(null);
      setSnapGuideY(null);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [allLayers, layer, tr.offsetX, tr.offsetY, tr.mirrorX, tr.mirrorY, canvasSize.width, canvasSize.height, elW, elH, cropL, cropT, cropW, cropH, cropCenterLocalX, cropCenterLocalY, scaleF, LW, lh, onTransformChange, onLayerChange]);

  const handleCropPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, side: 'left' | 'right' | 'top' | 'bottom') => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ processors: ensureProcessorEnabled(layer.processors, 'crop') });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startCl = cl, startCr = cr, startCt = ct, startCb = cb;
    const w = elW, h = elH;
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      if (side === 'left') {
        onLayerChange({ cropLeft: Math.max(0, Math.min(1 - startCr - 0.01, startCl + localDx / w)) });
      } else if (side === 'right') {
        onLayerChange({ cropRight: Math.max(0, Math.min(1 - startCl - 0.01, startCr - localDx / w)) });
      } else if (side === 'top') {
        onLayerChange({ cropTop: Math.max(0, Math.min(1 - startCb - 0.01, startCt + localDy / h)) });
      } else {
        onLayerChange({ cropBottom: Math.max(0, Math.min(1 - startCt - 0.01, startCb - localDy / h)) });
      }
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [cl, cr, ct, cb, elW, elH, displayRotation, mirrorSignX, mirrorSignY, onLayerChange, layer]);

  /** Axis-aligned counterpart of `handleCropPointerDown`, used when `!cropRotatesWithTransform` —
   * no rotation compensation needed, since `CropProcessor` clips a plain rectangle out of the
   * already-transformed, screen-axis-aligned canvas at this point. */
  const handleAxisCropPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, side: 'left' | 'right' | 'top' | 'bottom') => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ processors: ensureProcessorEnabled(layer.processors, 'crop') });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startCl = cl, startCr = cr, startCt = ct, startCb = cb;
    const w = LW * scaleF, h = lh * scaleF;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (side === 'left') {
        onLayerChange({ cropLeft: Math.max(0, Math.min(1 - startCr - 0.01, startCl + dx / w)) });
      } else if (side === 'right') {
        onLayerChange({ cropRight: Math.max(0, Math.min(1 - startCl - 0.01, startCr - dx / w)) });
      } else if (side === 'top') {
        onLayerChange({ cropTop: Math.max(0, Math.min(1 - startCb - 0.01, startCt + dy / h)) });
      } else {
        onLayerChange({ cropBottom: Math.max(0, Math.min(1 - startCt - 0.01, startCb - dy / h)) });
      }
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [cl, cr, ct, cb, LW, lh, scaleF, onLayerChange, layer]);

  const handleScaleCornerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, hSide: 'left' | 'right', vSide: 'top' | 'bottom') => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ processors: ensureProcessorEnabled(layer.processors, 'transform') });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const startScaleX = tr.scaleX;
    const startScaleY = tr.scaleY;
    const w = elW;
    const h = elH;
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const clampScale = (v: number) => Math.max(0.01, Math.min(4, v));

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const localDx = dx * cos + dy * sin;
      const localDy = -dx * sin + dy * cos;
      const signX = (hSide === 'left' ? -1 : 1) * mirrorSignX;
      const signY = (vSide === 'top' ? -1 : 1) * mirrorSignY;
      const scaleXFactor = 1 + (2 * signX * localDx) / w;
      const scaleYFactor = 1 + (2 * signY * localDy) / h;
      if (ev.shiftKey) {
        const dominant =
          Math.abs(scaleXFactor - 1) >= Math.abs(scaleYFactor - 1)
            ? scaleXFactor
            : scaleYFactor;
        const uniform = Math.max(0.01, dominant);
        const nextScaleX = clampScale(startScaleX * uniform);
        const nextScaleY = clampScale(startScaleY * uniform);
        onTransformChange({ scaleX: nextScaleX, scaleY: nextScaleY });
      } else {
        const nextScaleX = clampScale(startScaleX * scaleXFactor);
        const nextScaleY = clampScale(startScaleY * scaleYFactor);
        onTransformChange({ scaleX: nextScaleX, scaleY: nextScaleY });
      }
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [tr.scaleX, tr.scaleY, displayRotation, elW, elH, mirrorSignX, mirrorSignY, onTransformChange, layer, onLayerChange]);

  const handleRotatePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ processors: ensureProcessorEnabled(layer.processors, 'transform') });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const rect = cropBoxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx);
    const startRot = tr.rotation;

    const onMove = (ev: PointerEvent) => {
      const angle = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      const delta = (angle - startAngle) * 180 / Math.PI;
      onTransformChange({ rotation: startRot + delta });
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [tr.rotation, onTransformChange, layer, onLayerChange]);

  const handleCropReset = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 });
  }, [onLayerChange]);

  const handleWarpCornerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, corner: LayerWarpCornerKey) => {
    if (e.button !== 0 || !warpActive) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startCorner = { ...warp[corner] };
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startMx;
      const dy = ev.clientY - startMy;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const nx = Math.max(-1, Math.min(2, startCorner.x + localDx / elW));
      const ny = Math.max(-1, Math.min(2, startCorner.y + localDy / elH));
      onLayerChange({
        warp: {
          ...layer.warp,
          enabled: true,
          mode: 'corners',
          tl: warp.tl,
          tr: warp.tr,
          br: warp.br,
          bl: warp.bl,
          [corner]: { x: nx, y: ny },
        },
      });
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [warpActive, warp, displayRotation, mirrorSignX, mirrorSignY, elW, elH, onLayerChange, layer.warp]);

  const handleTextFrameMovePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !isTextLayer) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startTf = { ...resolveTextFrame(layer.textFrame) };
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const w = canvasSize.width;
    const h = canvasSize.height;
    const snapLayers = allLayers.length > 0 ? allLayers : [layer];
    const guidesX = buildVerticalSnapGuides(snapLayers, w, h, LW, lh, { skipTextFrameOnLayerId: layer.id });
    const guidesY = buildHorizontalSnapGuides(snapLayers, w, h, LW, lh, { skipTextFrameOnLayerId: layer.id });

    const onMove = (ev: PointerEvent) => {
      // Precision drag: hold Shift to move at 1/10 speed for pixel-level adjustments.
      const precision = ev.shiftKey ? 0.1 : 1;
      const dx = (ev.clientX - startMx) * precision;
      const dy = (ev.clientY - startMy) * precision;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const dnx = localDx / elW;
      const dny = localDy / elH;
      let nx = Math.max(0, Math.min(1 - startTf.w, startTf.x + dnx));
      let ny = Math.max(0, Math.min(1 - startTf.h, startTf.y + dny));
      const b = textFrameBoundsOverlay(
        boxLeft,
        boxTop,
        elW,
        elH,
        !!tr.mirrorX,
        !!tr.mirrorY,
        nx,
        ny,
        startTf.w,
        startTf.h,
      );
      const spx = pickBestSnapFromPositions(
        [b.cx, b.leftX, b.rightX],
        guidesX,
        SNAP_PX,
        adj => adj / (mirrorSignX * elW),
      );
      const spy = pickBestSnapFromPositions(
        [b.cy, b.topY, b.bottomY],
        guidesY,
        SNAP_PX,
        adj => adj / (mirrorSignY * elH),
      );
      if (spx.controlDelta !== 0) {
        nx = Math.max(0, Math.min(1 - startTf.w, nx + spx.controlDelta));
      }
      if (spy.controlDelta !== 0) {
        ny = Math.max(0, Math.min(1 - startTf.h, ny + spy.controlDelta));
      }
      setSnapGuideX(spx.guideAt);
      setSnapGuideY(spy.guideAt);
      onLayerChange({ textFrame: { ...startTf, x: nx, y: ny } });
    };
    const onUp = () => {
      setSnapGuideX(null);
      setSnapGuideY(null);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [
    isTextLayer,
    layer.id,
    layer.textFrame,
    allLayers,
    layer,
    elW,
    elH,
    displayRotation,
    tr.mirrorX,
    tr.mirrorY,
    mirrorSignX,
    mirrorSignY,
    boxLeft,
    boxTop,
    canvasSize.width,
    canvasSize.height,
    LW,
    lh,
    onLayerChange,
  ]);

  const handleTextFrameEdgePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, side: 'left' | 'right' | 'top' | 'bottom') => {
    if (e.button !== 0 || !isTextLayer) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startTf = { ...resolveTextFrame(layer.textFrame) };
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startMx;
      const dy = ev.clientY - startMy;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const dnx = localDx / elW;
      const dny = localDy / elH;
      let { x, y, w, h } = startTf;
      if (side === 'left') {
        let nx = x + dnx;
        let nw = w - dnx;
        if (nw < TF_MIN) {
          nx = x + w - TF_MIN;
          nw = TF_MIN;
        }
        if (nx < 0) {
          nw += nx;
          nx = 0;
        }
        onLayerChange({ textFrame: { x: nx, y, w: nw, h } });
      } else if (side === 'right') {
        let nw = Math.max(TF_MIN, Math.min(1 - x, w + dnx));
        onLayerChange({ textFrame: { x, y, w: nw, h } });
      } else if (side === 'top') {
        let ny = y + dny;
        let nh = h - dny;
        if (nh < TF_MIN) {
          ny = y + h - TF_MIN;
          nh = TF_MIN;
        }
        if (ny < 0) {
          nh += ny;
          ny = 0;
        }
        onLayerChange({ textFrame: { x, y, w, h: nh } });
      } else {
        let nh = Math.max(TF_MIN, Math.min(1 - y, h + dny));
        onLayerChange({ textFrame: { x, y, w, h: nh } });
      }
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [isTextLayer, layer.textFrame, elW, elH, displayRotation, mirrorSignX, mirrorSignY, onLayerChange, TF_MIN]);

  const handleTextFrameCornerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, hSide: 'left' | 'right', vSide: 'top' | 'bottom') => {
    if (e.button !== 0 || !isTextLayer) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startTf = { ...resolveTextFrame(layer.textFrame) };
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startMx;
      const dy = ev.clientY - startMy;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const dnx = localDx / elW;
      const dny = localDy / elH;
      const { x: sx, y: sy, w: sw, h: sh } = startTf;
      if (hSide === 'right' && vSide === 'bottom') {
        const nw = Math.max(TF_MIN, Math.min(1 - sx, sw + dnx));
        const nh = Math.max(TF_MIN, Math.min(1 - sy, sh + dny));
        onLayerChange({ textFrame: { x: sx, y: sy, w: nw, h: nh } });
      } else if (hSide === 'left' && vSide === 'bottom') {
        let nx = sx + dnx;
        let nw = sw - dnx;
        let nh = Math.max(TF_MIN, Math.min(1 - sy, sh + dny));
        if (nw < TF_MIN) {
          nx = sx + sw - TF_MIN;
          nw = TF_MIN;
        }
        if (nx < 0) {
          nw += nx;
          nx = 0;
        }
        onLayerChange({ textFrame: { x: nx, y: sy, w: nw, h: nh } });
      } else if (hSide === 'right' && vSide === 'top') {
        let ny = sy + dny;
        let nh = sh - dny;
        let nw = Math.max(TF_MIN, Math.min(1 - sx, sw + dnx));
        if (nh < TF_MIN) {
          ny = sy + sh - TF_MIN;
          nh = TF_MIN;
        }
        if (ny < 0) {
          nh += ny;
          ny = 0;
        }
        onLayerChange({ textFrame: { x: sx, y: ny, w: nw, h: nh } });
      } else {
        let nx = sx + dnx;
        let ny = sy + dny;
        let nw = sw - dnx;
        let nh = sh - dny;
        if (nw < TF_MIN) {
          nx = sx + sw - TF_MIN;
          nw = TF_MIN;
        }
        if (nh < TF_MIN) {
          ny = sy + sh - TF_MIN;
          nh = TF_MIN;
        }
        if (nx < 0) {
          nw += nx;
          nx = 0;
        }
        if (ny < 0) {
          nh += ny;
          ny = 0;
        }
        onLayerChange({ textFrame: { x: nx, y: ny, w: nw, h: nh } });
      }
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [isTextLayer, layer.textFrame, elW, elH, displayRotation, mirrorSignX, mirrorSignY, onLayerChange, TF_MIN]);

  const handleImageClipMaskPanPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || resolveGeneratorType(layer) !== 'image') return;
    e.preventDefault();
    e.stopPropagation();
    const norm = getImageClipMaskSingleCellNormRect(layer, LW, lh);
    if (!norm) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startPanX = layer.imageClipPanX ?? 0;
    const startPanY = layer.imageClipPanY ?? 0;
    const boxW = norm.nw * elW;
    const boxH = norm.nh * elH;
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startMx;
      const dy = ev.clientY - startMy;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const dPanX = (localDx / Math.max(1e-6, boxW)) * 2;
      const dPanY = (localDy / Math.max(1e-6, boxH)) * 2;
      onLayerChange({
        imageClipPanX: Math.max(-1, Math.min(1, startPanX + dPanX)),
        imageClipPanY: Math.max(-1, Math.min(1, startPanY + dPanY)),
      });
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [layer.imageClipPanX, layer.imageClipPanY, layer, LW, lh, elW, elH, displayRotation, mirrorSignX, mirrorSignY, onLayerChange]);

  const handleImageClipMaskResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, mode: ImageClipResizeMode) => {
    if (e.button !== 0 || resolveGeneratorType(layer) !== 'image') return;
    e.preventDefault();
    e.stopPropagation();
    const norm = getImageClipMaskSingleCellNormRect(layer, LW, lh);
    if (!norm) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startMx = e.clientX;
    const startMy = e.clientY;
    const startSw = norm.nw;
    const startSh = norm.nh;
    const unit = lh / 1080;
    const rot = (displayRotation * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const g0 = { ...(layer.imageClipGeometry ?? {}) };

    const applyGeom = (nw: number, nh: number) => {
      const nwCl = Math.max(IC_MASK_N_MIN, Math.min(1, nw));
      const nhCl = Math.max(IC_MASK_N_MIN, Math.min(1, nh));
      const gw = Math.max(1, Math.min(5000, Math.round((nwCl * LW) / unit)));
      const gh = Math.max(1, Math.min(5000, Math.round((nhCl * lh) / unit)));
      onLayerChange({ imageClipGeometry: { ...g0, width: gw, height: gh } });
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startMx;
      const dy = ev.clientY - startMy;
      const localDx = (dx * cos + dy * sin) * mirrorSignX;
      const localDy = (-dx * sin + dy * cos) * mirrorSignY;
      const dnx = localDx / elW;
      const dny = localDy / elH;
      let nw = startSw;
      let nh = startSh;
      if (mode === 'br') {
        nw = startSw + 2 * dnx;
        nh = startSh + 2 * dny;
      } else if (mode === 'tl') {
        nw = startSw - 2 * dnx;
        nh = startSh - 2 * dny;
      } else if (mode === 'tr') {
        nw = startSw + 2 * dnx;
        nh = startSh - 2 * dny;
      } else if (mode === 'bl') {
        nw = startSw - 2 * dnx;
        nh = startSh + 2 * dny;
      } else if (mode === 'e') {
        nw = startSw + 2 * dnx;
      } else if (mode === 'w') {
        nw = startSw - 2 * dnx;
      } else if (mode === 'n') {
        nh = startSh - 2 * dny;
      } else {
        nh = startSh + 2 * dny;
      }
      if (ev.shiftKey && (mode === 'br' || mode === 'tl' || mode === 'tr' || mode === 'bl')) {
        const ar = startSw / Math.max(1e-9, startSh);
        if (Math.abs(dnx) >= Math.abs(dny)) {
          nh = nw / ar;
        } else {
          nw = nh * ar;
        }
      }
      applyGeom(nw, nh);
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  }, [layer, LW, lh, elW, elH, displayRotation, mirrorSignX, mirrorSignY, onLayerChange, IC_MASK_N_MIN]);

  if (canvasSize.width === 0 || canvasSize.height === 0) return null;

  // CSS transform that mirrors the canvas global transform (applyTransform logic).
  // transform-origin: 50% 50% (canvas center) — same as the canvas pivot point.
  // In crop mode, fold in the same automatic "cover" scale the render engines use so
  // the fixed 16:9 frame always fully covers canvasSize (see VisualizerEngine.ts).
  const coverScale = cropToDefaultRatio
    ? Math.max(1, (16 / 9) * (canvasSize.height / canvasSize.width))
    : 1;
  const gtox = (gt.offsetX / 100) * (canvasSize.width / 2);
  const gtoy = (gt.offsetY / 100) * (canvasSize.height / 2);
  const gtsx = gt.scale * gt.scaleX * coverScale * (gt.mirrorX ? -1 : 1);
  const gtsy = gt.scale * gt.scaleY * coverScale * (gt.mirrorY ? -1 : 1);
  const globalCssTransform = `translate(${gtox}px, ${gtoy}px) rotate(${gt.rotation}deg) scaleX(${gtsx}) scaleY(${gtsy})`;

  const HANDLE_LONG = 28;
  const HANDLE_SHORT = 8;
  const HANDLE_OFFSET = 4;
  const HANDLE_CORNER = 12;
  const ROTATE_SIZE = 12;
  const ROTATE_OFFSET = 18;
  const TF_CORNER = 10;
  const TF_LONG = 22;
  const TF_SHORT = 7;
  const TF_OFF = 3;
  const WARP_HANDLE = 14;

  const tfPx = textFrameResolved
    ? {
        left: textFrameResolved.x * elW,
        top: textFrameResolved.y * elH,
        w: textFrameResolved.w * elW,
        h: textFrameResolved.h * elH,
      }
    : null;
  const warpPx = {
    tl: { left: warp.tl.x * elW, top: warp.tl.y * elH },
    tr: { left: warp.tr.x * elW, top: warp.tr.y * elH },
    br: { left: warp.br.x * elW, top: warp.br.y * elH },
    bl: { left: warp.bl.x * elW, top: warp.bl.y * elH },
  };
  const warpPolyline = `${warpPx.tl.left},${warpPx.tl.top} ${warpPx.tr.left},${warpPx.tr.top} ${warpPx.br.left},${warpPx.br.top} ${warpPx.bl.left},${warpPx.bl.top}`;

  const icNorm = resolveGeneratorType(layer) === 'image' ? getImageClipMaskSingleCellNormRect(layer, LW, lh) : null;
  const icPx = icNorm
    ? {
        left: icNorm.nx * elW,
        top: icNorm.ny * elH,
        w: icNorm.nw * elW,
        h: icNorm.nh * elH,
      }
    : null;

  const handleStyle = (cursor: string): React.CSSProperties => ({
    position: 'absolute',
    background: 'white',
    borderRadius: 3,
    cursor,
    pointerEvents: 'auto',
    boxShadow: '0 1px 4px rgba(0,0,0,0.6)',
    zIndex: 1,
  });
  const rotateHandleStyle: React.CSSProperties = {
    position: 'absolute',
    width: ROTATE_SIZE,
    height: ROTATE_SIZE,
    borderRadius: '50%',
    border: '2px solid rgba(255,255,255,0.95)',
    background: 'rgba(0,0,0,0.2)',
    cursor: 'grab',
    pointerEvents: 'auto',
    boxShadow: '0 1px 4px rgba(0,0,0,0.6)',
    zIndex: 2,
  };

  const textFrameHandleStyle = (cursor: string): React.CSSProperties => ({
    position: 'absolute',
    background: 'rgba(94, 234, 212, 0.95)',
    borderRadius: 2,
    cursor,
    pointerEvents: 'auto',
    boxShadow: '0 1px 4px rgba(0,0,0,0.55)',
    zIndex: 4,
    border: '1px solid rgba(15, 23, 42, 0.35)',
  });

  return (
    <div className="overlay-root">
      {snapGuideX != null && (
        <div className="overlay-snap-line overlay-snap-line--v" style={{ left: snapGuideX }} />
      )}
      {snapGuideY != null && (
        <div className="overlay-snap-line overlay-snap-line--h" style={{ top: snapGuideY }} />
      )}
      {/* Mirror the canvas global transform so the overlay tracks the transformed content */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '50% 50%',
          transform: globalCssTransform,
          pointerEvents: 'none',
        }}
      >
      <div
        style={{
          position: 'absolute',
          left: boxLeft,
          top: boxTop,
          width: elW,
          height: elH,
          transform: `rotate(${displayRotation}deg) scaleX(${mirrorSignX}) scaleY(${mirrorSignY})`,
          transformOrigin: 'center center',
          boxSizing: 'border-box',
          pointerEvents: 'auto',
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {warpActive && (
          <>
            <svg
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: elW,
                height: elH,
                overflow: 'visible',
                pointerEvents: 'none',
                zIndex: 2,
              }}
            >
              <polygon
                points={warpPolyline}
                fill="rgba(34, 211, 238, 0.08)"
                stroke="rgba(34, 211, 238, 0.95)"
                strokeWidth={2}
                strokeDasharray="7 5"
              />
            </svg>
            {(['tl', 'tr', 'br', 'bl'] as LayerWarpCornerKey[]).map((corner) => (
              <div
                key={corner}
                style={{
                  ...handleStyle('grab'),
                  left: warpPx[corner].left - WARP_HANDLE / 2,
                  top: warpPx[corner].top - WARP_HANDLE / 2,
                  width: WARP_HANDLE,
                  height: WARP_HANDLE,
                  borderRadius: '50%',
                  background: 'rgba(34, 211, 238, 0.95)',
                  zIndex: 5,
                }}
                onPointerDown={(e) => handleWarpCornerPointerDown(e, corner)}
                title={`Warp ${corner}`}
              />
            ))}
          </>
        )}

        {/* Dashed outline for full layer extent (only shown when crop is active) */}
        {cropRotatesWithTransform && hasCrop && (
          <div className="overlay-crop-outline" />
        )}

        {/* Dark overlays for cropped regions */}
        {cropRotatesWithTransform && hasCrop && <>
          {cl > 0 && <div className="overlay-crop-shadow" style={{ left: 0, top: 0, width: cropL, height: elH }} />}
          {cr > 0 && <div className="overlay-crop-shadow" style={{ left: cropL + cropW, top: 0, width: cr * elW, height: elH }} />}
          {ct > 0 && <div className="overlay-crop-shadow" style={{ left: cropL, top: 0, width: cropW, height: cropT }} />}
          {cb > 0 && <div className="overlay-crop-shadow" style={{ left: cropL, top: cropT + cropH, width: cropW, height: cb * elH }} />}
        </>}

        {/* Solid crop-region border + drag-to-move zone — spans the local box's cropped bounds
            when Crop precedes Transform (the crop moves/rotates together with it), or the full
            un-cropped box when Transform runs first (nothing's cropped yet at this point). */}
        <div
          style={{
            position: 'absolute',
            left: moveBoxL,
            top: moveBoxT,
            width: moveBoxW,
            height: moveBoxH,
            border: '2px solid rgba(255,255,255,0.85)',
            boxSizing: 'border-box',
            cursor: 'move',
            pointerEvents: 'auto',
          }}
          ref={cropBoxRef}
          onPointerDown={handleMovePointerDown}
          onDoubleClick={cropRotatesWithTransform && hasCrop ? handleCropReset : undefined}
          title={
            (cropRotatesWithTransform && hasCrop ? 'Drag to move · Double-click to reset crop' : 'Drag to move')
            + ' · Shift+drag for precision · Arrow keys to nudge'
          }
        />


        {/* Scale corner handles */}
        <div
          style={{
            ...handleStyle('nwse-resize'),
            left: moveBoxL - HANDLE_CORNER / 2,
            top: moveBoxT - HANDLE_CORNER / 2,
            width: HANDLE_CORNER,
            height: HANDLE_CORNER,
          }}
          onPointerDown={(e) => handleScaleCornerPointerDown(e, 'left', 'top')}
          title={t('scaleHandleTopLeft')}
        />
        <div
          style={{
            ...handleStyle('nesw-resize'),
            left: moveBoxL + moveBoxW - HANDLE_CORNER / 2,
            top: moveBoxT - HANDLE_CORNER / 2,
            width: HANDLE_CORNER,
            height: HANDLE_CORNER,
          }}
          onPointerDown={(e) => handleScaleCornerPointerDown(e, 'right', 'top')}
          title={t('scaleHandleTopRight')}
        />
        <div
          style={{
            ...handleStyle('nesw-resize'),
            left: moveBoxL - HANDLE_CORNER / 2,
            top: moveBoxT + moveBoxH - HANDLE_CORNER / 2,
            width: HANDLE_CORNER,
            height: HANDLE_CORNER,
          }}
          onPointerDown={(e) => handleScaleCornerPointerDown(e, 'left', 'bottom')}
          title={t('scaleHandleBottomLeft')}
        />
        <div
          style={{
            ...handleStyle('nwse-resize'),
            left: moveBoxL + moveBoxW - HANDLE_CORNER / 2,
            top: moveBoxT + moveBoxH - HANDLE_CORNER / 2,
            width: HANDLE_CORNER,
            height: HANDLE_CORNER,
          }}
          onPointerDown={(e) => handleScaleCornerPointerDown(e, 'right', 'bottom')}
          title={t('scaleHandleBottomRight')}
        />

        {/* Rotate handles - corners */}
        <div
          style={{
            ...rotateHandleStyle,
            left: moveBoxL - ROTATE_OFFSET - ROTATE_SIZE / 2,
            top: moveBoxT - ROTATE_OFFSET - ROTATE_SIZE / 2,
          }}
          onPointerDown={handleRotatePointerDown}
          title={t('rotateHandle')}
        />
        <div
          style={{
            ...rotateHandleStyle,
            left: moveBoxL + moveBoxW + ROTATE_OFFSET - ROTATE_SIZE / 2,
            top: moveBoxT - ROTATE_OFFSET - ROTATE_SIZE / 2,
          }}
          onPointerDown={handleRotatePointerDown}
          title={t('rotateHandle')}
        />
        <div
          style={{
            ...rotateHandleStyle,
            left: moveBoxL - ROTATE_OFFSET - ROTATE_SIZE / 2,
            top: moveBoxT + moveBoxH + ROTATE_OFFSET - ROTATE_SIZE / 2,
          }}
          onPointerDown={handleRotatePointerDown}
          title={t('rotateHandle')}
        />
        <div
          style={{
            ...rotateHandleStyle,
            left: moveBoxL + moveBoxW + ROTATE_OFFSET - ROTATE_SIZE / 2,
            top: moveBoxT + moveBoxH + ROTATE_OFFSET - ROTATE_SIZE / 2,
          }}
          onPointerDown={handleRotatePointerDown}
          title={t('rotateHandle')}
        />

        {cropRotatesWithTransform && (
          <>
            {/* Crop handle — left */}
            <div
              style={{
                ...handleStyle('ew-resize'),
                left: cropL - HANDLE_OFFSET,
                top: cropT + cropH / 2 - HANDLE_LONG / 2,
                width: HANDLE_SHORT,
                height: HANDLE_LONG,
              }}
              onPointerDown={(e) => handleCropPointerDown(e, 'left')}
              title={t('cropHandleLeft')}
            />
            {/* Crop handle — right */}
            <div
              style={{
                ...handleStyle('ew-resize'),
                left: cropL + cropW - HANDLE_OFFSET,
                top: cropT + cropH / 2 - HANDLE_LONG / 2,
                width: HANDLE_SHORT,
                height: HANDLE_LONG,
              }}
              onPointerDown={(e) => handleCropPointerDown(e, 'right')}
              title={t('cropHandleRight')}
            />
            {/* Crop handle — top */}
            <div
              style={{
                ...handleStyle('ns-resize'),
                left: cropL + cropW / 2 - HANDLE_LONG / 2,
                top: cropT - HANDLE_OFFSET,
                width: HANDLE_LONG,
                height: HANDLE_SHORT,
              }}
              onPointerDown={(e) => handleCropPointerDown(e, 'top')}
              title={t('cropHandleTop')}
            />
            {/* Crop handle — bottom */}
            <div
              style={{
                ...handleStyle('ns-resize'),
                left: cropL + cropW / 2 - HANDLE_LONG / 2,
                top: cropT + cropH - HANDLE_OFFSET,
                width: HANDLE_LONG,
                height: HANDLE_SHORT,
              }}
              onPointerDown={(e) => handleCropPointerDown(e, 'bottom')}
              title={t('cropHandleBottom')}
            />
          </>
        )}

        {tfPx && (
          <>
            <div
              className="overlay-text-frame"
              style={{
                position: 'absolute',
                left: tfPx.left,
                top: tfPx.top,
                width: tfPx.w,
                height: tfPx.h,
                boxSizing: 'border-box',
                cursor: 'move',
                pointerEvents: 'auto',
                zIndex: 3,
              }}
              onPointerDown={handleTextFrameMovePointerDown}
              title={t('textFrameOverlayMove')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nwse-resize'),
                left: tfPx.left - TF_CORNER / 2,
                top: tfPx.top - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleTextFrameCornerPointerDown(e, 'left', 'top')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nesw-resize'),
                left: tfPx.left + tfPx.w - TF_CORNER / 2,
                top: tfPx.top - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleTextFrameCornerPointerDown(e, 'right', 'top')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nesw-resize'),
                left: tfPx.left - TF_CORNER / 2,
                top: tfPx.top + tfPx.h - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleTextFrameCornerPointerDown(e, 'left', 'bottom')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nwse-resize'),
                left: tfPx.left + tfPx.w - TF_CORNER / 2,
                top: tfPx.top + tfPx.h - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleTextFrameCornerPointerDown(e, 'right', 'bottom')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ew-resize'),
                left: tfPx.left - TF_OFF,
                top: tfPx.top + tfPx.h / 2 - TF_LONG / 2,
                width: TF_SHORT,
                height: TF_LONG,
              }}
              onPointerDown={(e) => handleTextFrameEdgePointerDown(e, 'left')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ew-resize'),
                left: tfPx.left + tfPx.w - TF_OFF,
                top: tfPx.top + tfPx.h / 2 - TF_LONG / 2,
                width: TF_SHORT,
                height: TF_LONG,
              }}
              onPointerDown={(e) => handleTextFrameEdgePointerDown(e, 'right')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ns-resize'),
                left: tfPx.left + tfPx.w / 2 - TF_LONG / 2,
                top: tfPx.top - TF_OFF,
                width: TF_LONG,
                height: TF_SHORT,
              }}
              onPointerDown={(e) => handleTextFrameEdgePointerDown(e, 'top')}
              title={t('textFrameOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ns-resize'),
                left: tfPx.left + tfPx.w / 2 - TF_LONG / 2,
                top: tfPx.top + tfPx.h - TF_OFF,
                width: TF_LONG,
                height: TF_SHORT,
              }}
              onPointerDown={(e) => handleTextFrameEdgePointerDown(e, 'bottom')}
              title={t('textFrameOverlayResize')}
            />
          </>
        )}

        {icPx && (
          <>
            <div
              className="overlay-text-frame"
              style={{
                position: 'absolute',
                left: icPx.left,
                top: icPx.top,
                width: icPx.w,
                height: icPx.h,
                boxSizing: 'border-box',
                cursor: 'move',
                pointerEvents: 'auto',
                zIndex: 3,
              }}
              onPointerDown={handleImageClipMaskPanPointerDown}
              title={t('imageClipMaskOverlayPan')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nwse-resize'),
                left: icPx.left - TF_CORNER / 2,
                top: icPx.top - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'tl')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nesw-resize'),
                left: icPx.left + icPx.w - TF_CORNER / 2,
                top: icPx.top - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'tr')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nesw-resize'),
                left: icPx.left - TF_CORNER / 2,
                top: icPx.top + icPx.h - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'bl')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('nwse-resize'),
                left: icPx.left + icPx.w - TF_CORNER / 2,
                top: icPx.top + icPx.h - TF_CORNER / 2,
                width: TF_CORNER,
                height: TF_CORNER,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'br')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ew-resize'),
                left: icPx.left - TF_OFF,
                top: icPx.top + icPx.h / 2 - TF_LONG / 2,
                width: TF_SHORT,
                height: TF_LONG,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'w')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ew-resize'),
                left: icPx.left + icPx.w - TF_OFF,
                top: icPx.top + icPx.h / 2 - TF_LONG / 2,
                width: TF_SHORT,
                height: TF_LONG,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'e')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ns-resize'),
                left: icPx.left + icPx.w / 2 - TF_LONG / 2,
                top: icPx.top - TF_OFF,
                width: TF_LONG,
                height: TF_SHORT,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 'n')}
              title={t('imageClipMaskOverlayResize')}
            />
            <div
              style={{
                ...textFrameHandleStyle('ns-resize'),
                left: icPx.left + icPx.w / 2 - TF_LONG / 2,
                top: icPx.top + icPx.h - TF_OFF,
                width: TF_LONG,
                height: TF_SHORT,
              }}
              onPointerDown={(e) => handleImageClipMaskResizePointerDown(e, 's')}
              title={t('imageClipMaskOverlayResize')}
            />
          </>
        )}
      </div>

      {/* Axis-aligned crop overlay — used instead of the rotated one above when Transform runs
          before Crop in the chain (see `cropRotatesWithTransform`'s comment): CropProcessor clips
          a plain rectangle out of the already-transformed canvas at that point, so its true
          on-canvas position doesn't rotate/move with the layer box. */}
      {!cropRotatesWithTransform && (
        <>
          {hasCrop && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: LW * scaleF,
                height: lh * scaleF,
                border: '1px dashed rgba(255,255,255,0.35)',
                boxSizing: 'border-box',
                pointerEvents: 'none',
              }}
            />
          )}
          {hasCrop && <>
            {cl > 0 && <div className="overlay-crop-shadow" style={{ left: 0, top: 0, width: axisCropL, height: lh * scaleF }} />}
            {cr > 0 && <div className="overlay-crop-shadow" style={{ left: axisCropL + axisCropW, top: 0, width: cr * LW * scaleF, height: lh * scaleF }} />}
            {ct > 0 && <div className="overlay-crop-shadow" style={{ left: axisCropL, top: 0, width: axisCropW, height: axisCropT }} />}
            {cb > 0 && <div className="overlay-crop-shadow" style={{ left: axisCropL, top: axisCropT + axisCropH, width: axisCropW, height: cb * lh * scaleF }} />}
          </>}
          <div
            style={{
              position: 'absolute',
              left: axisCropL,
              top: axisCropT,
              width: axisCropW,
              height: axisCropH,
              border: '2px solid rgba(255,255,255,0.85)',
              boxSizing: 'border-box',
              pointerEvents: hasCrop ? 'auto' : 'none',
            }}
            onDoubleClick={hasCrop ? handleCropReset : undefined}
            title={hasCrop ? t('cropDoubleClickReset') : undefined}
          />
          <div
            style={{
              ...handleStyle('ew-resize'),
              left: axisCropL - HANDLE_OFFSET,
              top: axisCropT + axisCropH / 2 - HANDLE_LONG / 2,
              width: HANDLE_SHORT,
              height: HANDLE_LONG,
            }}
            onPointerDown={(e) => handleAxisCropPointerDown(e, 'left')}
            title={t('cropHandleLeft')}
          />
          <div
            style={{
              ...handleStyle('ew-resize'),
              left: axisCropL + axisCropW - HANDLE_OFFSET,
              top: axisCropT + axisCropH / 2 - HANDLE_LONG / 2,
              width: HANDLE_SHORT,
              height: HANDLE_LONG,
            }}
            onPointerDown={(e) => handleAxisCropPointerDown(e, 'right')}
            title={t('cropHandleRight')}
          />
          <div
            style={{
              ...handleStyle('ns-resize'),
              left: axisCropL + axisCropW / 2 - HANDLE_LONG / 2,
              top: axisCropT - HANDLE_OFFSET,
              width: HANDLE_LONG,
              height: HANDLE_SHORT,
            }}
            onPointerDown={(e) => handleAxisCropPointerDown(e, 'top')}
            title={t('cropHandleTop')}
          />
          <div
            style={{
              ...handleStyle('ns-resize'),
              left: axisCropL + axisCropW / 2 - HANDLE_LONG / 2,
              top: axisCropT + axisCropH - HANDLE_OFFSET,
              width: HANDLE_LONG,
              height: HANDLE_SHORT,
            }}
            onPointerDown={(e) => handleAxisCropPointerDown(e, 'bottom')}
            title={t('cropHandleBottom')}
          />
        </>
      )}
      </div>
    </div>
  );
}
