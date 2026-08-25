import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import { resolveTextFrame, resolveLayerOpacity } from '@shared/renderUtils.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

export const SNAP_PX = 8;

export type SnapScalarResult = {
  adjustment: number;
  guideAt: number | null;
};

function isDefaultTransform(tr: EffectTransform): boolean {
  return (
    tr.rotation === DEFAULT_TRANSFORM.rotation
    && tr.mirrorX === DEFAULT_TRANSFORM.mirrorX
    && tr.mirrorY === DEFAULT_TRANSFORM.mirrorY
    && tr.offsetX === DEFAULT_TRANSFORM.offsetX
    && tr.offsetY === DEFAULT_TRANSFORM.offsetY
    && tr.scale === DEFAULT_TRANSFORM.scale
    && tr.scaleX === DEFAULT_TRANSFORM.scaleX
    && tr.scaleY === DEFAULT_TRANSFORM.scaleY
  );
}

/**
 * Layers that are not text and have no crop and default transform add no useful guides
 * (full-canvas stack); skip them when building snap targets.
 */
export function layerContributesSnapGuides(layer: Layer): boolean {
  const gt = resolveGeneratorType(layer);
  if (gt === 'text' || gt === 'subtitles' || layer.text !== undefined) return true;
  const cl = layer.cropLeft ?? 0;
  const cr = layer.cropRight ?? 0;
  const ct = layer.cropTop ?? 0;
  const cb = layer.cropBottom ?? 0;
  const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
  const tr = layer.transform ?? DEFAULT_TRANSFORM;
  return hasCrop || !isDefaultTransform(tr);
}

/** Pick smallest |g - pos| among guides within threshold. */
export function snapScalar(pos: number, guides: readonly number[], threshold: number): SnapScalarResult {
  let adjustment = 0;
  let guideAt: number | null = null;
  let bestMag = threshold + 1;
  for (const g of guides) {
    const adj = g - pos;
    const m = Math.abs(adj);
    if (m <= threshold && m < bestMag - 1e-6) {
      bestMag = m;
      adjustment = adj;
      guideAt = g;
    }
  }
  return { adjustment, guideAt };
}

/** Among several feature positions (center, edges), apply the snap with smallest |overlay adjustment|. */
export function pickBestSnapFromPositions(
  positions: readonly number[],
  guides: readonly number[],
  threshold: number,
  overlayDeltaToControl: (overlayAdj: number) => number,
): { controlDelta: number; guideAt: number | null } {
  let bestControl = 0;
  let bestOverlayMag = threshold + 1;
  let guideAt: number | null = null;
  for (const pos of positions) {
    const s = snapScalar(pos, guides, threshold);
    if (s.guideAt === null) continue;
    const m = Math.abs(s.adjustment);
    if (m < bestOverlayMag - 1e-6) {
      bestOverlayMag = m;
      bestControl = overlayDeltaToControl(s.adjustment);
      guideAt = s.guideAt;
    }
  }
  return { controlDelta: bestControl, guideAt };
}

type BoxMetrics = {
  boxLeft: number;
  boxTop: number;
  elW: number;
  elH: number;
  mirrorSignX: number;
  mirrorSignY: number;
  cropLeftX: number;
  cropCenterX: number;
  cropRightX: number;
  cropTopY: number;
  cropCenterY: number;
  cropBottomY: number;
  textLeftX: number | null;
  textCenterX: number | null;
  textRightX: number | null;
  textTopY: number | null;
  textCenterY: number | null;
  textBottomY: number | null;
};

function computeBoxMetrics(layer: Layer, canvasW: number, canvasH: number, LW: number, lh: number): BoxMetrics | null {
  if (canvasW <= 0) return null;
  const scaleF = canvasW / LW;
  const tr = layer.transform ?? DEFAULT_TRANSFORM;
  const ox = (tr.offsetX / 100) * (LW / 2);
  const oy = (tr.offsetY / 100) * (lh / 2);
  const sx = Math.abs(tr.scale * tr.scaleX);
  const sy = Math.abs(tr.scale * tr.scaleY);
  const cx = (LW / 2 + ox) * scaleF;
  const cy = (lh / 2 + oy) * scaleF;
  const elW = sx * canvasW;
  const elH = sy * canvasH;
  const boxLeft = cx - elW / 2;
  const boxTop = cy - elH / 2;
  const mirrorSignX = tr.mirrorX ? -1 : 1;
  const mirrorSignY = tr.mirrorY ? -1 : 1;

  const cl = layer.cropLeft ?? 0;
  const cr = layer.cropRight ?? 0;
  const ct = layer.cropTop ?? 0;
  const cb = layer.cropBottom ?? 0;
  const cropL = cl * elW;
  const cropT = ct * elH;
  const cropW = (1 - cl - cr) * elW;
  const cropH = (1 - ct - cb) * elH;
  const cropCenterLocalX = tr.mirrorX ? elW - (cropL + cropW / 2) : cropL + cropW / 2;
  const cropCenterLocalY = tr.mirrorY ? elH - (cropT + cropH / 2) : cropT + cropH / 2;
  const cropVisLeftLocal = tr.mirrorX ? elW - cropL - cropW : cropL;
  const cropVisRightLocal = tr.mirrorX ? elW - cropL : cropL + cropW;
  const cropVisTopLocal = tr.mirrorY ? elH - cropT - cropH : cropT;
  const cropVisBotLocal = tr.mirrorY ? elH - cropT : cropT + cropH;

  const cropCenterX = boxLeft + cropCenterLocalX;
  const cropCenterY = boxTop + cropCenterLocalY;
  const cropLeftX = boxLeft + cropVisLeftLocal;
  const cropRightX = boxLeft + cropVisRightLocal;
  const cropTopY = boxTop + cropVisTopLocal;
  const cropBottomY = boxTop + cropVisBotLocal;

  const isText = (() => { const gt = resolveGeneratorType(layer); return gt === 'text' || gt === 'subtitles' || layer.text !== undefined; })();
  let textLeftX: number | null = null;
  let textCenterX: number | null = null;
  let textRightX: number | null = null;
  let textTopY: number | null = null;
  let textCenterY: number | null = null;
  let textBottomY: number | null = null;
  if (isText) {
    const tf = resolveTextFrame(layer.textFrame);
    const tfl = tf.x * elW;
    const tfw = tf.w * elW;
    const tft = tf.y * elH;
    const tfh = tf.h * elH;
    const tVisLeft = tr.mirrorX ? elW - tfl - tfw : tfl;
    const tVisRight = tr.mirrorX ? elW - tfl : tfl + tfw;
    const tVisTop = tr.mirrorY ? elH - tft - tfh : tft;
    const tVisBot = tr.mirrorY ? elH - tft : tft + tfh;
    textLeftX = boxLeft + tVisLeft;
    textRightX = boxLeft + tVisRight;
    textCenterX = (textLeftX + textRightX) / 2;
    textTopY = boxTop + tVisTop;
    textBottomY = boxTop + tVisBot;
    textCenterY = (textTopY + textBottomY) / 2;
  }

  return {
    boxLeft,
    boxTop,
    elW,
    elH,
    mirrorSignX,
    mirrorSignY,
    cropLeftX,
    cropCenterX,
    cropRightX,
    cropTopY,
    cropCenterY,
    cropBottomY,
    textLeftX,
    textCenterX,
    textRightX,
    textTopY,
    textCenterY,
    textBottomY,
  };
}

function addCropX(out: Set<number>, m: BoxMetrics): void {
  out.add(m.cropLeftX);
  out.add(m.cropCenterX);
  out.add(m.cropRightX);
}

function addCropY(out: Set<number>, m: BoxMetrics): void {
  out.add(m.cropTopY);
  out.add(m.cropCenterY);
  out.add(m.cropBottomY);
}

function addTextX(out: Set<number>, m: BoxMetrics): void {
  if (m.textCenterX == null) return;
  out.add(m.textLeftX!);
  out.add(m.textCenterX);
  out.add(m.textRightX!);
}

function addTextY(out: Set<number>, m: BoxMetrics): void {
  if (m.textCenterY == null) return;
  out.add(m.textTopY!);
  out.add(m.textCenterY);
  out.add(m.textBottomY!);
}

/** Vertical guide X positions (overlay px): canvas center + all crop + text frames (optional skip text on one layer). */
export function buildVerticalSnapGuides(
  layers: Layer[],
  canvasW: number,
  canvasH: number,
  LW: number,
  lh: number,
  options?: { skipTextFrameOnLayerId?: string },
): number[] {
  const out = new Set<number>();
  out.add(canvasW / 2);
  for (const L of layers) {
    if (L.visible === false || resolveLayerOpacity(L) === 0) continue;
    if (!layerContributesSnapGuides(L)) continue;
    const m = computeBoxMetrics(L, canvasW, canvasH, LW, lh);
    if (!m) continue;
    addCropX(out, m);
    if (options?.skipTextFrameOnLayerId === L.id) continue;
    addTextX(out, m);
  }
  return Array.from(out);
}

export function buildHorizontalSnapGuides(
  layers: Layer[],
  canvasW: number,
  canvasH: number,
  LW: number,
  lh: number,
  options?: { skipTextFrameOnLayerId?: string },
): number[] {
  const out = new Set<number>();
  out.add(canvasH / 2);
  for (const L of layers) {
    if (L.visible === false || resolveLayerOpacity(L) === 0) continue;
    if (!layerContributesSnapGuides(L)) continue;
    const m = computeBoxMetrics(L, canvasW, canvasH, LW, lh);
    if (!m) continue;
    addCropY(out, m);
    if (options?.skipTextFrameOnLayerId === L.id) continue;
    addTextY(out, m);
  }
  return Array.from(out);
}

/** Text frame bounds in overlay coordinates (normalized frame, w/h fixed during move). */
export function textFrameBoundsOverlay(
  boxLeft: number,
  boxTop: number,
  elW: number,
  elH: number,
  trMirrorX: boolean,
  trMirrorY: boolean,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
): { cx: number; cy: number; leftX: number; rightX: number; topY: number; bottomY: number } {
  const wf = nw * elW;
  const hf = nh * elH;
  const tfl = nx * elW;
  const tft = ny * elH;
  const tVisLeft = trMirrorX ? elW - tfl - wf : tfl;
  const tVisRight = trMirrorX ? elW - tfl : tfl + wf;
  const tVisTop = trMirrorY ? elH - tft - hf : tft;
  const tVisBot = trMirrorY ? elH - tft : tft + hf;
  const leftX = boxLeft + tVisLeft;
  const rightX = boxLeft + tVisRight;
  const topY = boxTop + tVisTop;
  const bottomY = boxTop + tVisBot;
  return {
    cx: (leftX + rightX) / 2,
    cy: (topY + bottomY) / 2,
    leftX,
    rightX,
    topY,
    bottomY,
  };
}
