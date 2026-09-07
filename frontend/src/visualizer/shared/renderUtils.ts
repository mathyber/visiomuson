import type { Ctx2D } from './canvas.js';
import type { AudioData } from './audioData.js';
import type { LayerProcessorInstance } from './modules/types.js';

// ── Generator resolution normalization ─────────────────────────────────────

/**
 * Both engines' per-layer draw loop apply `ctx.scale(resScale, resScale)` before calling into a
 * spectrum/effect generator's `draw()`, and pass it "logical" (1080p-equivalent) width/height
 * instead of the real buffer pixel dimensions — see this function's call sites in
 * `VisualizerEngine.ts`/`OfflineRenderWorker.ts`. Canvas2D's lineWidth/shadowBlur/arc-radii/text
 * are all specified in the transformed user-space, so a generator author can write pixel
 * constants "as if always at 1080p" (e.g. `const radius = 26`) and get correct proportions at any
 * resolution for free, without sprinkling a manual resScale through the generator's own code.
 *
 * A generator that specifically needs the REAL device-pixel dimensions (e.g. to size its own
 * internal offscreen working canvas for quality/performance, like a downscaled simulation grid)
 * can recover them via `params.__resScale` (injected alongside this at the same call sites):
 * `realWidth = width * __resScale`.
 */
export function generatorResScale(width: number, height: number): number {
  return Math.min(width, height) / 1080;
}

/**
 * Applies `Layer.generatorContentScale` around the center of a generator's own logical
 * width/height, so its elements shrink/grow inward before drawing instead of being clipped by
 * the canvas edge and then rescaled as a raster (which is what `transform.scale` does further
 * down the chain). Call after `ctx.scale(resScale, resScale)`, with the same logical
 * (post-resScale) width/height passed to the generator's `draw()` — used by the effect/spectrum
 * branches in both engines' generator dispatch. The 3d branch doesn't use this: its content is a
 * rasterized Three.js frame already clipped by the camera frustum at render time, so a 2D-ctx
 * shrink afterward can't recover the clipped geometry — instead `renderTest3dLayer` drives
 * `camera.zoom` directly (see its doc comment in `test3dLayer.ts`).
 */
export function applyGeneratorContentScale(ctx: Ctx2D, contentScale: number, width: number, height: number): void {
  if (contentScale === 1) return;
  const cx = width / 2;
  const cy = height / 2;
  ctx.translate(cx, cy);
  ctx.scale(contentScale, contentScale);
  ctx.translate(-cx, -cy);
}

// ── Crossing detector helpers ──────────────────────────────────────────────

/**
 * Merge one or more detectors into a single active/level result.
 * sources is an array of detector indices (parallel to data.crossings[]).
 * Falls back to detector 0 when sources is empty.
 */
export function resolveCrossings(
  data: AudioData,
  sources: number[],
): { active: boolean; level: number } {
  const indices = sources.length > 0 ? sources : [0];
  let active = false;
  let level = 0;
  for (const idx of indices) {
    const c = data.crossings[idx];
    if (!c) continue;
    if (c.active) active = true;
    if (c.level > level) level = c.level;
  }
  return { active, level };
}

// ── Timeline segment helpers ───────────────────────────────────────────────

/** One independent visible interval on the timeline, in seconds. Bounds are always concrete (no open-ended nulls). */
export interface LayerTimeSegment {
  startTime: number;
  endTime: number;
}

interface LayerTimingData {
  startTime?: number | null;
  endTime?: number | null;
  segments?: LayerTimeSegment[] | null;
}

/**
 * Resolves a layer's timeline visibility to a list of concrete segments.
 * When `segments` is set (non-empty) it wins; otherwise falls back to the legacy
 * single `startTime`/`endTime` range, with null/undefined bounds clamped to `duration`.
 */
export function getLayerTimeSegments(layer: LayerTimingData, duration: number): LayerTimeSegment[] {
  if (layer.segments && layer.segments.length > 0) return layer.segments;
  return [{ startTime: layer.startTime ?? 0, endTime: layer.endTime ?? duration }];
}

/** Whether the layer is active at `time`, honoring either legacy start/end or the multi-segment `segments` field. */
export function isLayerActiveAtTime(layer: LayerTimingData, time: number): boolean {
  if (layer.segments && layer.segments.length > 0) {
    return layer.segments.some(seg => time >= seg.startTime && time < seg.endTime);
  }
  if (layer.startTime != null && time < layer.startTime) return false;
  if (layer.endTime != null && time >= layer.endTime) return false;
  return true;
}

// ── Subtitle cue helpers ───────────────────────────────────────────────────

/** One word's active-time window within a cue, in absolute seconds — same time base as
 *  `SubtitleCue.startTime`/`endTime`. Populated by import parsers or manual cue-editor timing;
 *  when a cue has none, `deriveEvenWordTiming` synthesizes one at render time (never persisted). */
export interface SubtitleWord {
  text: string;
  startTime: number;
  endTime: number;
}

/** One subtitle line with its own active time range, in seconds. */
export interface SubtitleCue {
  /** Stable identity for the cue editor's UI (e.g. React keys); not used by rendering. */
  id?: string;
  startTime: number;
  endTime: number;
  text: string;
  /** Explicit per-word karaoke timing. Absent/empty falls back to `deriveEvenWordTiming`. */
  words?: SubtitleWord[] | null;
}

interface SubtitleLayerData {
  cues?: SubtitleCue[] | null;
  karaokeEnabled?: boolean;
}

/**
 * Cue active at `time`, or `undefined` when no cue covers it.
 * Assumes `cues` are sorted ascending by `startTime` and non-overlapping (enforced by the cue editor/importer).
 */
export function resolveActiveSubtitleCue(layer: SubtitleLayerData, time: number): SubtitleCue | undefined {
  const cues = layer.cues;
  if (!cues || cues.length === 0) return undefined;
  let lo = 0, hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cue = cues[mid];
    if (time < cue.startTime) hi = mid - 1;
    else if (time >= cue.endTime) lo = mid + 1;
    else return cue;
  }
  return undefined;
}

/** Text of the cue active at `time`, or `undefined` when no cue covers it. */
export function resolveActiveSubtitleCueText(layer: SubtitleLayerData, time: number): string | undefined {
  return resolveActiveSubtitleCue(layer, time)?.text;
}

/**
 * Distributes `[start, end]` across `tokens` proportionally to each token's character length.
 * The last token's `endTime` is snapped exactly to `end` to avoid float drift leaving a sliver
 * unsung. Shared by `deriveEvenWordTiming` and every karaoke import parser (VTT/LRC/ASS), since
 * each can have a single timestamp cover more than one word.
 */
export function distributeWordsEvenly(tokens: string[], start: number, end: number): SubtitleWord[] {
  if (tokens.length === 0) return [];
  const totalChars = tokens.reduce((sum, t) => sum + t.length, 0);
  const duration = Math.max(0, end - start);
  const words: SubtitleWord[] = [];
  let cursor = start;
  for (let i = 0; i < tokens.length; i++) {
    const share = totalChars > 0 ? (tokens[i]!.length / totalChars) * duration : duration / tokens.length;
    const wordStart = cursor;
    const wordEnd = i === tokens.length - 1 ? end : cursor + share;
    words.push({ text: tokens[i]!, startTime: wordStart, endTime: wordEnd });
    cursor = wordEnd;
  }
  return words;
}

/**
 * Whitespace-tokenizes `cue.text` (same `/\s+/` split `wrapParagraphToLines` uses for wrapping, so
 * word order/count always matches what's actually drawn) and evenly distributes the cue's own
 * time range across the tokens. Pure/deterministic — recomputed at render time, never persisted,
 * so it tracks live edits to cue text or duration.
 */
export function deriveEvenWordTiming(cue: SubtitleCue): SubtitleWord[] {
  const tokens = cue.text.split(/\s+/).filter(t => t.length > 0);
  return distributeWordsEvenly(tokens, cue.startTime, cue.endTime);
}

/**
 * Per-word sung/unsung state for whatever cue is active at `time`, or `undefined` when karaoke
 * doesn't apply (disabled on the layer, or no active cue). Uses the active cue's own `words` when
 * present, else falls back to `deriveEvenWordTiming`. "Sung" means the word's `startTime` has been
 * reached or passed — highlighting turns on and stays on, it never resets (discrete per-word
 * highlight, not a wipe that un-highlights after `endTime`).
 */
export function resolveKaraokeWordStates(
  layer: SubtitleLayerData,
  time: number,
): { text: string; sung: boolean }[] | undefined {
  if (!layer.karaokeEnabled) return undefined;
  const cue = resolveActiveSubtitleCue(layer, time);
  if (!cue) return undefined;
  const words = cue.words && cue.words.length > 0 ? cue.words : deriveEvenWordTiming(cue);
  if (words.length === 0) return undefined;
  return words.map(w => ({ text: w.text, sung: time >= w.startTime }));
}

// ── Minimal layer types ───────────────────────────────────────────────────────

/** Normalized text box within the layer canvas (0..1 on each axis). */
export interface TextFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TEXT_FRAME_MIN = 0.03;

/** Half logical layer width (960/1920 ≈ half Full HD frame width). */
const DEFAULT_TEXT_FRAME_W = 0.5;
/** ~3 lines at default editor font 64px and line-height 1.25, normalized like drawText (ref height 1080). */
const DEFAULT_TEXT_FRAME_H = (3 * 64 * 1.25) / 1080;

/** Centered default: half width, ~three lines tall. */
export const DEFAULT_TEXT_FRAME: TextFrame = {
  x: (1 - DEFAULT_TEXT_FRAME_W) / 2,
  y: (1 - DEFAULT_TEXT_FRAME_H) / 2,
  w: DEFAULT_TEXT_FRAME_W,
  h: DEFAULT_TEXT_FRAME_H,
};

/**
 * Sanitize optional `textFrame` from API/storage.
 * Returns `undefined` when absent or unusable.
 */
export function normalizeTextFrame(raw: unknown): TextFrame | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const x = typeof o.x === 'number' && Number.isFinite(o.x) ? o.x : 0;
  const y = typeof o.y === 'number' && Number.isFinite(o.y) ? o.y : 0;
  let w = typeof o.w === 'number' && Number.isFinite(o.w) ? o.w : 1;
  let h = typeof o.h === 'number' && Number.isFinite(o.h) ? o.h : 1;
  let nx = Math.max(0, Math.min(1, x));
  let ny = Math.max(0, Math.min(1, y));
  w = Math.max(TEXT_FRAME_MIN, Math.min(1, w));
  h = Math.max(TEXT_FRAME_MIN, Math.min(1, h));
  if (nx + w > 1) nx = Math.max(0, 1 - w);
  if (ny + h > 1) ny = Math.max(0, 1 - h);
  return { x: nx, y: ny, w, h };
}

/** Always returns a valid text box; missing/invalid input → centered default frame. */
export function resolveTextFrame(raw: unknown): TextFrame {
  return normalizeTextFrame(raw) ?? DEFAULT_TEXT_FRAME;
}

const TEXT_LINE_HEIGHT_MIN = 1;
const TEXT_LINE_HEIGHT_MAX = 3;
const DEFAULT_TEXT_LINE_HEIGHT = 1.25;

export function resolveTextLineHeight(layer: TextLayerData): number {
  const v = layer.textParams?.textLineHeight;
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_TEXT_LINE_HEIGHT;
  return Math.max(TEXT_LINE_HEIGHT_MIN, Math.min(TEXT_LINE_HEIGHT_MAX, v));
}

/** Fields used by drawText — structural subset of any Layer type. `textParams` (font/color/
 * decoration/alignment/stroke) is shared by `text` and `subtitles` layers alike — see
 * `./textSchema.ts` for why it's a flat bag here rather than a typed shape. */
export interface TextLayerData {
  text?: string;
  textParams?: Record<string, unknown>;
  textFrame?: TextFrame;
  /** Render-only, never persisted on `Layer` — callers resolve this per-frame via
   *  `resolveKaraokeWordStates` and attach it to a synthetic layer object before calling
   *  `drawText`. Same left-to-right order as `text`'s whitespace tokenization. Absent/empty
   *  renders `text` in the uniform `textParams.textColor`, exactly as before this field existed. */
  karaokeWords?: { text: string; sung: boolean }[];
  /** Fill color for words where `sung === true`. Falls back to `textParams.textColor` if unset. */
  karaokeHighlightColor?: string;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon' | 'heart' | 'star';

/** Same ordered set as the "shape" layer type — reuse for image clip UI and validation. */
export const SHAPE_KINDS: readonly ShapeKind[] = ['rect', 'ellipse', 'line', 'polygon', 'heart', 'star'];

export function isShapeKind(v: unknown): v is ShapeKind {
  return typeof v === 'string' && (SHAPE_KINDS as readonly string[]).includes(v);
}

/** Image clip mask: same nested fields as a shape layer (`shapeGeometry` → `imageClipGeometry`, etc.). */
export type ImageClipMaskLayerData = {
  /** When `false`, mask is off but other `imageClip*` fields may remain for the editor. Omitted/`true` with a kind = on (legacy: kind set, flag omitted = on). */
  imageClipMaskEnabled?: boolean;
  imageClipShapeKind?: ShapeKind;
  imageClipGeometry?: ShapeLayerData['shapeGeometry'];
  imageClipStyle?: ShapeLayerData['shapeStyle'];
  imageClipRepeat?: ShapeLayerData['shapeRepeat'];
  imageClipAudio?: ShapeLayerData['shapeAudio'];
  /** Pan fitted image under mask: -1..1 maps to max legal shift along each axis (0 = centered on mask). */
  imageClipPanX?: number;
  imageClipPanY?: number;
};

/** Whether the image bitmap should be clipped by the figure mask (preview + all renders). */
export function isImageClipMaskActive(layer: ImageClipMaskLayerData): boolean {
  if (layer.imageClipMaskEnabled === false) return false;
  const k = layer.imageClipShapeKind;
  if (!k || k === 'line') return false;
  return true;
}

/** Half-axes of the clip mask in layer pixels (same box as `applyImageShapeClip` single cell). */
export function getImageClipMaskHalfAxes(layer: ImageClipMaskLayerData, lw: number, lh: number): { hx: number; hy: number } {
  const unit = Math.min(lw, lh) / 1080;
  const geometry = layer.imageClipGeometry ?? {};
  const baseWidthPx = Math.max(1, (geometry.width ?? 200) * unit);
  const baseHeightPx = Math.max(1, (geometry.height ?? 200) * unit);
  return { hx: baseWidthPx * 0.5, hy: baseHeightPx * 0.5 };
}

/** Pixel offset to add to `computeDrawRect`'s `dx`/`dy` so another region of the bitmap shows through the mask. */
export function computeImageClipPanPixelShift(
  layer: ImageClipMaskLayerData,
  lw: number,
  lh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): { px: number; py: number } {
  if (!isImageClipMaskActive(layer)) return { px: 0, py: 0 };
  const nx = typeof layer.imageClipPanX === 'number' && Number.isFinite(layer.imageClipPanX)
    ? clamp(layer.imageClipPanX, -1, 1)
    : 0;
  const ny = typeof layer.imageClipPanY === 'number' && Number.isFinite(layer.imageClipPanY)
    ? clamp(layer.imageClipPanY, -1, 1)
    : 0;
  const { hx, hy } = getImageClipMaskHalfAxes(layer, lw, lh);
  const cx = lw * 0.5;
  const cy = lh * 0.5;
  const minPanX = cx + hx - dx - dw;
  const maxPanX = cx - hx - dx;
  const minPanY = cy + hy - dy - dh;
  const maxPanY = cy - hy - dy;
  let px = 0;
  let py = 0;
  if (minPanX <= maxPanX) {
    px = minPanX + (maxPanX - minPanX) * ((nx + 1) * 0.5);
  }
  if (minPanY <= maxPanY) {
    py = minPanY + (maxPanY - minPanY) * ((ny + 1) * 0.5);
  }
  return { px, py };
}
export type ShapeRenderMode = 'fill' | 'stroke' | 'fill+stroke';
export type ShapeDistributionMode = 'single' | 'repeat';
export type ShapeLayout = 'grid' | 'radial';
export type ShapePulseMode = 'none' | 'scale' | 'strokeWidth' | 'fillOpacity';
export type ShapeLineCap = 'butt' | 'round' | 'square';

export interface ShapeLayerData {
  shapeKind?: ShapeKind;
  shapeStyle?: {
    renderMode?: ShapeRenderMode;
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
  };
  shapeGeometry?: {
    width?: number;
    height?: number;
    cornerRadius?: number;
    sides?: number;
    lineCap?: ShapeLineCap;
  };
  shapeRepeat?: {
    distributionMode?: ShapeDistributionMode;
    repeatCount?: number;
    layout?: ShapeLayout;
    gapX?: number;
    gapY?: number;
    radialRadius?: number;
    radialStartAngle?: number;
    jitter?: number;
    autoFitToCanvas?: boolean;
    seed?: number;
  };
  shapeAudio?: {
    pulseMode?: ShapePulseMode;
    pulseAmount?: number;
  };
}

/** Fields used by applyTransform — structural subset of EffectTransform / Transform. */
export interface TransformData {
  rotation: number;
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
  scaleX: number;
  scaleY: number;
}

export type LayerWarpCornerKey = 'tl' | 'tr' | 'br' | 'bl';

export interface LayerWarpPoint {
  /** Normalized layer-space X. 0 = left edge, 1 = right edge. */
  x: number;
  /** Normalized layer-space Y. 0 = top edge, 1 = bottom edge. */
  y: number;
}

export interface LayerWarpData {
  enabled?: boolean;
  mode?: 'tilt' | 'corners';
  projection?: 'perspective' | 'bilinear';
  tiltYawDeg?: number;
  tiltPitchDeg?: number;
  tiltPerspective?: number;
  tl?: Partial<LayerWarpPoint> | null;
  tr?: Partial<LayerWarpPoint> | null;
  br?: Partial<LayerWarpPoint> | null;
  bl?: Partial<LayerWarpPoint> | null;
  /** Mesh density for the Canvas 2D approximation. */
  subdivisions?: number;
}

export const DEFAULT_LAYER_WARP_POINTS: Record<LayerWarpCornerKey, LayerWarpPoint> = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
};

export const DEFAULT_LAYER_WARP_DATA: Required<Pick<LayerWarpData, 'enabled' | 'mode' | 'projection' | 'subdivisions' | 'tiltYawDeg' | 'tiltPitchDeg' | 'tiltPerspective'>> & Record<LayerWarpCornerKey, LayerWarpPoint> = {
  enabled: false,
  mode: 'tilt',
  projection: 'perspective',
  tiltYawDeg: 0,
  tiltPitchDeg: 0,
  tiltPerspective: 1,
  subdivisions: 12,
  ...DEFAULT_LAYER_WARP_POINTS,
};

const DEFAULT_TRANSFORM_DATA: TransformData = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};

/** Layer subset: static transform + optional continuous spin (degrees per second of audio time). */
export type LayerWithSpinAndTransform = {
  transform?: Partial<TransformData> | TransformData | null;
  spin?: boolean;
  spinSpeedDegPerSec?: number;
  swing?: boolean;
  swingAmplitudeDeg?: number;
  swingSpeedHz?: number;
  sway?: boolean;
  swayAmplitudeX?: number;
  swayAmplitudeY?: number;
  swaySpeedHz?: number;
  swayPhase?: number;
  panZoom?: boolean;
  panZoomZoomTo?: number;
  panZoomX?: number;
  panZoomY?: number;
  panZoomSpeed?: number;
  startTime?: number | null;
};

export function computeLayerSpinRotationDeg(
  layer: Pick<LayerWithSpinAndTransform, 'spin' | 'spinSpeedDegPerSec'>,
  audioTimeSec: number,
): number {
  if (!layer.spin) return 0;
  const t = typeof audioTimeSec === 'number' && Number.isFinite(audioTimeSec) ? audioTimeSec : 0;
  const raw = layer.spinSpeedDegPerSec;
  const speed = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(-1080, Math.min(1080, raw)) : 45;
  return t * speed;
}

export function computeLayerSwingRotationDeg(
  layer: Pick<LayerWithSpinAndTransform, 'swing' | 'swingAmplitudeDeg' | 'swingSpeedHz'>,
  audioTimeSec: number,
): number {
  if (!layer.swing) return 0;
  const t = typeof audioTimeSec === 'number' && Number.isFinite(audioTimeSec) ? audioTimeSec : 0;
  const amp = typeof layer.swingAmplitudeDeg === 'number' && Number.isFinite(layer.swingAmplitudeDeg) ? layer.swingAmplitudeDeg : 15;
  const speed = typeof layer.swingSpeedHz === 'number' && layer.swingSpeedHz > 0 ? Math.min(layer.swingSpeedHz, 20) : 0.5;
  return amp * Math.sin(2 * Math.PI * speed * t);
}

export function computeLayerSwayOffset(
  layer: Pick<LayerWithSpinAndTransform, 'sway' | 'swayAmplitudeX' | 'swayAmplitudeY' | 'swaySpeedHz' | 'swayPhase'>,
  audioTimeSec: number,
): { x: number; y: number } {
  if (!layer.sway) return { x: 0, y: 0 };
  const t = typeof audioTimeSec === 'number' && Number.isFinite(audioTimeSec) ? audioTimeSec : 0;
  const ampX = typeof layer.swayAmplitudeX === 'number' && Number.isFinite(layer.swayAmplitudeX) ? layer.swayAmplitudeX : 5;
  const ampY = typeof layer.swayAmplitudeY === 'number' && Number.isFinite(layer.swayAmplitudeY) ? layer.swayAmplitudeY : 0;
  const speed = typeof layer.swaySpeedHz === 'number' && layer.swaySpeedHz > 0 ? Math.min(layer.swaySpeedHz, 20) : 0.5;
  const phaseDeg = typeof layer.swayPhase === 'number' && Number.isFinite(layer.swayPhase) ? layer.swayPhase : 90;
  const angle = 2 * Math.PI * speed * t;
  return {
    x: ampX * Math.sin(angle),
    y: ampY * Math.sin(angle + (phaseDeg * Math.PI) / 180),
  };
}

/**
 * Slow, seamlessly looping zoom+pan ("pan & zoom" / Ken Burns) camera move.
 * Ping-pongs rest -> peak -> rest via cosine easing so it loops cleanly for any clip length,
 * and is timed from the layer's own startTime so the sweep restarts when the layer appears.
 */
export function computeLayerPanZoom(
  layer: Pick<LayerWithSpinAndTransform, 'panZoom' | 'panZoomZoomTo' | 'panZoomX' | 'panZoomY' | 'panZoomSpeed' | 'startTime'>,
  audioTimeSec: number,
): { scale: number; offsetXPercent: number; offsetYPercent: number } {
  if (!layer.panZoom) return { scale: 1, offsetXPercent: 0, offsetYPercent: 0 };
  const zoomTo = clampFinite(layer.panZoomZoomTo, 1, 2, 1.15);
  const panX = clampFinite(layer.panZoomX, -1, 1, 0);
  const panY = clampFinite(layer.panZoomY, -1, 1, 0);
  const speed = clampFinite(layer.panZoomSpeed, 0.1, 5, 1);
  const durationS = 10 / speed;
  const t0 = clampFinite(audioTimeSec, -1e9, 1e9, 0) - (layer.startTime ?? 0);
  const t = (1 - Math.cos((Math.max(0, t0) / durationS) * Math.PI)) / 2; // 0 -> 1 -> 0
  const s = 1 + (zoomTo - 1) * t;
  return {
    scale: s,
    offsetXPercent: (s - 1) * panX * t * 100,
    offsetYPercent: (s - 1) * panY * t * 100,
  };
}

/**
 * Per-layer transform including time-based spin, sway and pan/zoom (manual transform + motion
 * combined into ONE matrix); `audioTimeSec` is timeline / playback time in seconds.
 *
 * Only used by the simplified third render path (`LayerRealThumbnail.tsx`'s live thumbnail,
 * `VisualizerEngine.ts`'s project-thumbnail loop) — the main preview/export pipeline uses
 * `applyManualLayerTransform`/`applyMotionOnlyTransform` below as two independent, reorderable
 * processor steps (`TransformProcessor`/`LayerMotionProcessor`, migration: Transform/Motion split).
 * Combining manual transform + motion into one matrix here is NOT pixel-identical to running them
 * as two sequential buffer transforms when both a nonzero manual offset AND active spin/swing/
 * panZoom-scale are present (the manual offset ends up rotated/scaled by the motion transform in
 * the sequential case, since rotating/scaling a translation is not the same as just adding
 * offsets) — an accepted, disclosed trade-off for true chain reorderability, not a bug.
 */
export function applyLayerTransform(
  c: Ctx2D,
  layer: LayerWithSpinAndTransform,
  w: number,
  h: number,
  audioTimeSec: number,
): void {
  const t = { ...DEFAULT_TRANSFORM_DATA, ...(layer.transform ?? {}) };
  const spinDeg = computeLayerSpinRotationDeg(layer, audioTimeSec);
  const swingDeg = computeLayerSwingRotationDeg(layer, audioTimeSec);
  const sway = computeLayerSwayOffset(layer, audioTimeSec);
  const panZoom = computeLayerPanZoom(layer, audioTimeSec);
  applyTransform(c, {
    ...t,
    rotation: t.rotation + spinDeg + swingDeg,
    offsetX: t.offsetX + sway.x + panZoom.offsetXPercent,
    offsetY: t.offsetY + sway.y + panZoom.offsetYPercent,
    scale: t.scale * panZoom.scale,
  }, w, h);
}

/** Manual transform only (offset/scale/rotation/mirror) — the `TransformProcessor` chain step. */
export function applyManualLayerTransform(
  c: Ctx2D,
  layer: Pick<LayerWithSpinAndTransform, 'transform'>,
  w: number,
  h: number,
): void {
  const t = { ...DEFAULT_TRANSFORM_DATA, ...(layer.transform ?? {}) };
  applyTransform(c, t, w, h);
}

/** Spin + swing + sway + panZoom only, no manual transform — the `LayerMotionProcessor` chain step. */
export function applyMotionOnlyTransform(
  c: Ctx2D,
  layer: LayerWithSpinAndTransform,
  w: number,
  h: number,
  audioTimeSec: number,
): void {
  const spinDeg = computeLayerSpinRotationDeg(layer, audioTimeSec);
  const swingDeg = computeLayerSwingRotationDeg(layer, audioTimeSec);
  const sway = computeLayerSwayOffset(layer, audioTimeSec);
  const panZoom = computeLayerPanZoom(layer, audioTimeSec);
  applyTransform(c, {
    ...DEFAULT_TRANSFORM_DATA,
    rotation: spinDeg + swingDeg,
    offsetX: sway.x + panZoom.offsetXPercent,
    offsetY: sway.y + panZoom.offsetYPercent,
    scale: panZoom.scale,
  }, w, h);
}

function clampFinite(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

function computeTiltWarpCorners(yawDeg: number, pitchDeg: number, perspective: number): Record<LayerWarpCornerKey, LayerWarpPoint> {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const camera = 1.8;
  const project = (x: number, y: number): LayerWarpPoint => {
    const x1 = x * cosY;
    const z1 = -x * sinY;
    const y2 = y * cosP - z1 * sinP;
    const z2 = y * sinP + z1 * cosP;
    const s = camera / Math.max(0.2, camera - z2 * perspective);
    return { x: x1 * s + 0.5, y: y2 * s + 0.5 };
  };
  return {
    tl: project(-0.5, -0.5),
    tr: project(0.5, -0.5),
    br: project(0.5, 0.5),
    bl: project(-0.5, 0.5),
  };
}

export function resolveLayerWarp(
  warp?: LayerWarpData | null,
): Required<Pick<LayerWarpData, 'enabled' | 'mode' | 'projection' | 'subdivisions' | 'tiltYawDeg' | 'tiltPitchDeg' | 'tiltPerspective'>> & Record<LayerWarpCornerKey, LayerWarpPoint> {
  const mode = warp?.mode ?? DEFAULT_LAYER_WARP_DATA.mode;
  const tiltYawDeg = clampFinite(warp?.tiltYawDeg, -75, 75, DEFAULT_LAYER_WARP_DATA.tiltYawDeg);
  const tiltPitchDeg = clampFinite(warp?.tiltPitchDeg, -75, 75, DEFAULT_LAYER_WARP_DATA.tiltPitchDeg);
  const tiltPerspective = clampFinite(warp?.tiltPerspective, 0, 2, DEFAULT_LAYER_WARP_DATA.tiltPerspective);
  const point = (key: LayerWarpCornerKey): LayerWarpPoint => {
    const raw = warp?.[key];
    const def = DEFAULT_LAYER_WARP_POINTS[key];
    return {
      x: clampFinite(raw?.x, -1, 2, def.x),
      y: clampFinite(raw?.y, -1, 2, def.y),
    };
  };
  const corners = mode === 'tilt'
    ? computeTiltWarpCorners(tiltYawDeg, tiltPitchDeg, tiltPerspective)
    : {
        tl: point('tl'),
        tr: point('tr'),
        br: point('br'),
        bl: point('bl'),
      };
  return {
    enabled: !!warp?.enabled,
    mode,
    projection: warp?.projection ?? DEFAULT_LAYER_WARP_DATA.projection,
    tiltYawDeg,
    tiltPitchDeg,
    tiltPerspective,
    subdivisions: Math.round(clampFinite(warp?.subdivisions, 2, 32, DEFAULT_LAYER_WARP_DATA.subdivisions)),
    ...corners,
  };
}

export function isLayerWarpActive(warp?: LayerWarpData | null): boolean {
  return resolveLayerWarp(warp).enabled;
}

export type FitMode = 'contain' | 'cover' | 'fill' | 'none' | undefined;

export interface LayerPostFxData {
  postFx?: {
    blurPx?: number;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    hueRotateDeg?: number;
    grayscale?: number;
    sepia?: number;
    invert?: number;
  };
}

/**
 * `opacity`/`postFx` are `'plugin'` kinds now, not flat `Layer` fields (see `LAYER_PROCESSOR_TYPES`'s
 * doc comment in `modules/types.ts`) — display code that used to read `layer.opacity`/`layer.postFx`
 * directly needs to look the current value up in `processors[]` instead. Both resolvers only
 * consider an *enabled* instance (a bypassed step reads as neutral) — the one behavior change from
 * the old always-applied flat fields, and the more correct one: it now actually matches what the
 * real render chain does with a disabled step.
 */
export function resolveLayerOpacity(layer: { processors?: LayerProcessorInstance[] }): number {
  const inst = layer.processors?.find(p => p.type === 'plugin' && p.kind === 'opacity' && p.enabled);
  const value = inst?.type === 'plugin' ? inst.params.opacity : undefined;
  return typeof value === 'number' ? value : 1;
}

/** `postFx` itself split into two independent kinds, `blur` and `colorGrade` (see
 * `LAYER_PROCESSOR_TYPES`'s doc comment) — this merges whichever of the two is currently enabled
 * back into one `LayerPostFxData['postFx']`-shaped object, for display/compositing code that just
 * wants "this layer's current combined look" (`LayerRealThumbnail.tsx`'s live preview,
 * `LayerEditorFrame.tsx`'s summary line) without caring which kind each field came from. */
export function resolveLayerPostFx(layer: { processors?: LayerProcessorInstance[] }): LayerPostFxData['postFx'] {
  const blur = layer.processors?.find(p => p.type === 'plugin' && p.kind === 'blur' && p.enabled);
  const colorGrade = layer.processors?.find(p => p.type === 'plugin' && p.kind === 'colorGrade' && p.enabled);
  const blurParams = blur?.type === 'plugin' ? blur.params : undefined;
  const colorGradeParams = colorGrade?.type === 'plugin' ? colorGrade.params : undefined;
  if (!blurParams && !colorGradeParams) return undefined;
  return { ...blurParams, ...colorGradeParams } as LayerPostFxData['postFx'];
}

export interface LayerAudioOverrideData {
  layerSensitivity?: number;
  layerSmoothing?: number;
}

export function computePulseScale(
  audioData: Pick<AudioData, 'energy'> | null,
  intensity: number,
  enabled = true,
): number {
  if (!enabled || !audioData) return 1;
  return 1 + audioData.energy * intensity * 0.3;
}

// ── Pure utilities ────────────────────────────────────────────────────────────

/** Convert a hex color + alpha to an `rgba(...)` CSS string. */
export function toRgba(color: string, alpha: number): string {
  const hex = color.trim().replace('#', '');
  const valid = hex.length === 3 || hex.length === 6;
  if (!valid) return `rgba(10, 10, 15, ${alpha})`;
  const full = hex.length === 3
    ? hex.split('').map(ch => ch + ch).join('')
    : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Compute the background trail alpha for a given FPS so that the visual decay
 * rate stays constant regardless of frame rate.
 * Calibrated to 60 fps (keeps 15 % of the previous frame each tick).
 */
export function trailAlpha(fps: number): number {
  return 1 - Math.pow(0.15, 60 / fps);
}

/**
 * Compute the destination rect for drawing an image into a canvas with a given
 * fit mode (same semantics as CSS `object-fit`).
 */
export function computeDrawRect(
  imgW: number, imgH: number,
  canvasW: number, canvasH: number,
  fit: FitMode,
): { dx: number; dy: number; dw: number; dh: number } {
  switch (fit) {
    case 'contain': {
      const s = Math.min(canvasW / imgW, canvasH / imgH);
      const dw = imgW * s, dh = imgH * s;
      return { dx: (canvasW - dw) / 2, dy: (canvasH - dh) / 2, dw, dh };
    }
    case 'cover': {
      const s = Math.max(canvasW / imgW, canvasH / imgH);
      const dw = imgW * s, dh = imgH * s;
      return { dx: (canvasW - dw) / 2, dy: (canvasH - dh) / 2, dw, dh };
    }
    case 'none':
      return { dx: (canvasW - imgW) / 2, dy: (canvasH - imgH) / 2, dw: imgW, dh: imgH };
    default: // 'fill'
      return { dx: 0, dy: 0, dw: canvasW, dh: canvasH };
  }
}

/** Clamped blur radius (px) from a layer's postFx params — shared with `BlurProcessor` so it
 * can size its edge-extend padding using the same bound as the filter string itself. */
export function getLayerPostFxBlurPx(layer: LayerPostFxData): number {
  return typeof layer.postFx?.blurPx === 'number'
    ? Math.max(0, Math.min(64, layer.postFx.blurPx))
    : 0;
}

/**
 * Build a CSS-like canvas filter string for per-layer post-processing.
 * Returns null when filter is neutral and should be skipped.
 *
 * `blurResScale` normalizes `blurPx` the same way `BlurProcessor` does: the stored value is
 * authored "as if always at 1080p", while `blur(Npx)`'s sigma is in real device pixels, so a
 * caller drawing at some other size must pass `generatorResScale(w, h)` or the same setting
 * blurs far harder on a small canvas (`LayerRealThumbnail.tsx`'s 320x180 thumbnail was ~6x too
 * strong). `ColorGradeProcessor` never passes a `blurPx` at all, so its default of 1 is moot.
 */
export function buildLayerPostFxFilter(layer: LayerPostFxData, blurResScale = 1): string | null {
  const blurPx = getLayerPostFxBlurPx(layer) * blurResScale;
  const brightness = typeof layer.postFx?.brightness === 'number'
    ? Math.max(0, Math.min(3, layer.postFx.brightness))
    : 1;
  const contrast = typeof layer.postFx?.contrast === 'number'
    ? Math.max(0, Math.min(3, layer.postFx.contrast))
    : 1;
  const saturation = typeof layer.postFx?.saturation === 'number'
    ? Math.max(0, Math.min(3, layer.postFx.saturation))
    : 1;
  const hueRotateDeg = typeof layer.postFx?.hueRotateDeg === 'number'
    ? Math.max(-180, Math.min(180, layer.postFx.hueRotateDeg))
    : 0;
  const grayscale = typeof layer.postFx?.grayscale === 'number'
    ? Math.max(0, Math.min(1, layer.postFx.grayscale))
    : 0;
  const sepia = typeof layer.postFx?.sepia === 'number'
    ? Math.max(0, Math.min(1, layer.postFx.sepia))
    : 0;
  const invert = typeof layer.postFx?.invert === 'number'
    ? Math.max(0, Math.min(1, layer.postFx.invert))
    : 0;

  const parts: string[] = [];
  if (blurPx > 0.001) parts.push(`blur(${blurPx.toFixed(3)}px)`);
  if (Math.abs(brightness - 1) >= 0.001) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (Math.abs(contrast - 1) >= 0.001) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(saturation - 1) >= 0.001) parts.push(`saturate(${saturation.toFixed(3)})`);
  if (Math.abs(hueRotateDeg) >= 0.001) parts.push(`hue-rotate(${hueRotateDeg.toFixed(3)}deg)`);
  if (grayscale > 0.001) parts.push(`grayscale(${grayscale.toFixed(3)})`);
  if (sepia > 0.001) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (invert > 0.001) parts.push(`invert(${invert.toFixed(3)})`);
  return parts.length > 0 ? parts.join(' ') : null;
}

// ── Per-layer audio processing ────────────────────────────────────────────────

/**
 * Return a new AudioData with amplitude-like fields scaled by `sensitivity` and
 * bounded to [0, 1] (waveform stays in [-1, 1]).
 * Spectrum arrays use soft saturation so high sensitivity keeps spectral shape
 * instead of flattening many bins into the same hard ceiling.
 * When sensitivity === 1 the original object is returned unchanged.
 */
export function scaleAudioData(data: AudioData, sensitivity: number): AudioData {
  if (sensitivity === 1) return data;
  const s = sensitivity;
  const cl = (v: number) => Math.max(0, Math.min(1, v * s));
  const scaleSpectrumValue = (v: number) => {
    const unit = Math.max(0, Math.min(1, v));
    if (s <= 1) return unit * s;
    const boosted = unit * s;
    return Math.max(0, Math.min(1, boosted / (1 + boosted - unit)));
  };
  const scaleWaveformF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = Math.max(-1, Math.min(1, arr[i] * s));
    return out;
  };
  const scaleSpectrumF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = scaleSpectrumValue(arr[i]);
    return out;
  };
  return {
    ...data,
    frequencies: scaleSpectrumF32(data.frequencies),
    waveform: scaleWaveformF32(data.waveform),
    octaveBands: scaleSpectrumF32(data.octaveBands),
    bass: cl(data.bass), mid: cl(data.mid), treble: cl(data.treble),
    subBass: cl(data.subBass), presence: cl(data.presence), air: cl(data.air),
    energy: cl(data.energy), energySmoothed: cl(data.energySmoothed),
    spectralFlux: cl(data.spectralFlux),
    onsetStrength: cl(data.onsetStrength),
    kick: cl(data.kick), snare: cl(data.snare), hat: cl(data.hat),
  };
}

export function applySpectrumFloorCut(data: AudioData, floorCut: number): AudioData {
  const clampedCut = Math.max(0, Math.min(0.95, floorCut));
  if (clampedCut <= 0) return data;

  const scale = 1 / (1 - clampedCut);
  const trimF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      out[i] = Math.max(0, Math.min(1, (arr[i] - clampedCut) * scale));
    }
    return out;
  };

  return {
    ...data,
    frequencies: trimF32(data.frequencies),
    octaveBands: trimF32(data.octaveBands),
  };
}

export function applySpectrumPower(data: AudioData, power: number): AudioData {
  const clampedPower = Math.max(1, Math.min(4, power));
  if (Math.abs(clampedPower - 1) <= 1e-6) return data;

  const transformF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      out[i] = Math.max(0, Math.min(1, Math.pow(Math.max(0, arr[i]), clampedPower)));
    }
    return out;
  };

  return {
    ...data,
    frequencies: transformF32(data.frequencies),
    octaveBands: transformF32(data.octaveBands),
  };
}

export function applySpectrumAmplitude(data: AudioData, amplitude: number): AudioData {
  const clampedAmplitude = Math.max(0.1, Math.min(3, amplitude));
  if (Math.abs(clampedAmplitude - 1) <= 1e-6) return data;

  const scaleSpectrumValue = (value: number) => {
    const unit = Math.max(0, Math.min(1, value));
    if (clampedAmplitude <= 1) return unit * clampedAmplitude;
    const boosted = unit * clampedAmplitude;
    return Math.max(0, Math.min(1, boosted / (1 + boosted - unit)));
  };

  const transformF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      out[i] = scaleSpectrumValue(arr[i]);
    }
    return out;
  };

  return {
    ...data,
    frequencies: transformF32(data.frequencies),
    octaveBands: transformF32(data.octaveBands),
  };
}

export function applySpectrumCommonSettings(
  data: AudioData,
  settings?: { floorCut?: number; power?: number; amplitude?: number },
): AudioData {
  if (!settings) return data;
  let tuned = data;
  if (typeof settings.amplitude === 'number') {
    tuned = applySpectrumAmplitude(tuned, settings.amplitude);
  }
  if (typeof settings.floorCut === 'number') {
    tuned = applySpectrumFloorCut(tuned, settings.floorCut);
  }
  if (typeof settings.power === 'number') {
    tuned = applySpectrumPower(tuned, settings.power);
  }
  return tuned;
}

/**
 * Exponential moving average blend of two AudioData frames.
 * `alpha` is the smoothing factor: 0 = no smoothing (returns `next`), 0.99 = very slow.
 * Boolean / discrete fields are taken from `next` unchanged.
 */
export function smoothAudioData(prev: AudioData, next: AudioData, alpha: number): AudioData {
  if (alpha <= 0) return next;
  const a = alpha, b = 1 - alpha;
  const lerp = (p: number, n: number) => p * a + n * b;
  const lerpF32 = (p: Float32Array, n: Float32Array) => {
    const len = Math.min(p.length, n.length);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) out[i] = p[i] * a + n[i] * b;
    return out;
  };
  return {
    ...next,
    frequencies: lerpF32(prev.frequencies, next.frequencies),
    waveform: lerpF32(prev.waveform, next.waveform),
    octaveBands: lerpF32(prev.octaveBands, next.octaveBands),
    bass: lerp(prev.bass, next.bass), mid: lerp(prev.mid, next.mid), treble: lerp(prev.treble, next.treble),
    subBass: lerp(prev.subBass, next.subBass), presence: lerp(prev.presence, next.presence), air: lerp(prev.air, next.air),
    energy: lerp(prev.energy, next.energy), energySmoothed: lerp(prev.energySmoothed, next.energySmoothed),
    spectralCentroid: lerp(prev.spectralCentroid, next.spectralCentroid),
    spectralFlux: lerp(prev.spectralFlux, next.spectralFlux),
    onsetStrength: lerp(prev.onsetStrength, next.onsetStrength),
    kick: lerp(prev.kick, next.kick), snare: lerp(prev.snare, next.snare), hat: lerp(prev.hat, next.hat),
  };
}

function approxEqual(a: number, b: number, epsilon = 1e-6): boolean {
  return Math.abs(a - b) <= epsilon;
}

export function applyAudioSettings(
  data: AudioData,
  sensitivity: number,
  smoothing: number,
  prev?: AudioData,
): AudioData {
  const clampedSensitivity = Math.max(0.2, Math.min(3, sensitivity));
  const clampedSmoothing = Math.max(0, Math.min(0.99, smoothing));
  const scaled = approxEqual(clampedSensitivity, 1) ? data : scaleAudioData(data, clampedSensitivity);
  if (clampedSmoothing <= 0) return scaled;
  return prev ? smoothAudioData(prev, scaled, clampedSmoothing) : scaled;
}

export function hasDistinctLayerAudioSettings(
  layer: LayerAudioOverrideData,
  globalSensitivity: number,
  globalSmoothing: number,
): boolean {
  return (
    (typeof layer.layerSensitivity === 'number' && !approxEqual(layer.layerSensitivity, globalSensitivity))
    || (typeof layer.layerSmoothing === 'number' && !approxEqual(layer.layerSmoothing, globalSmoothing))
  );
}

// ── Canvas drawing helpers ────────────────────────────────────────────────────

/**
 * Apply a layer/global transform (rotate, mirror, scale, offset) to any
 * compatible 2D canvas context, centred on (w/2, h/2).
 */
export function applyTransform(c: Ctx2D, t: TransformData, w: number, h: number, srcW: number = w, srcH: number = h): void {
  const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale, scaleX, scaleY } = t;
  const ox = (offsetX / 100) * (w / 2);
  const oy = (offsetY / 100) * (h / 2);
  c.translate(w / 2 + ox, h / 2 + oy);
  c.rotate((rotation * Math.PI) / 180);
  const sx = scale * scaleX * (mirrorX ? -1 : 1);
  const sy = scale * scaleY * (mirrorY ? -1 : 1);
  c.scale(sx, sy);
  c.translate(-srcW / 2, -srcH / 2);
}

/** Maps a single point through the same `w×h` same-size transform `applyTransform` applies to a
 * whole canvas — used to track where a reference point (e.g. a crop rect's center) ends up after a
 * later `transform`/`layerMotion` chain step runs on top of it, so a step further down the chain
 * (Pulse) can pivot on that point's *current* buffer position instead of its pre-transform one. */
export function transformPoint(px: number, py: number, t: TransformData, w: number, h: number): { x: number; y: number } {
  const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale, scaleX, scaleY } = t;
  const ox = (offsetX / 100) * (w / 2);
  const oy = (offsetY / 100) * (h / 2);
  const sx = scale * scaleX * (mirrorX ? -1 : 1);
  const sy = scale * scaleY * (mirrorY ? -1 : 1);
  const rot = (rotation * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const lx = (px - w / 2) * sx;
  const ly = (py - h / 2) * sy;
  return {
    x: w / 2 + ox + (lx * cos - ly * sin),
    y: h / 2 + oy + (lx * sin + ly * cos),
  };
}

function lerpPoint(a: LayerWarpPoint, b: LayerWarpPoint, t: number): LayerWarpPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function bilerpWarpPoint(
  tl: LayerWarpPoint,
  tr: LayerWarpPoint,
  br: LayerWarpPoint,
  bl: LayerWarpPoint,
  u: number,
  v: number,
): LayerWarpPoint {
  const top = lerpPoint(tl, tr, u);
  const bottom = lerpPoint(bl, br, u);
  return lerpPoint(top, bottom, v);
}

function projectiveWarpPoint(
  tl: LayerWarpPoint,
  tr: LayerWarpPoint,
  br: LayerWarpPoint,
  bl: LayerWarpPoint,
  u: number,
  v: number,
): LayerWarpPoint {
  const x0 = tl.x, y0 = tl.y;
  const x1 = tr.x, y1 = tr.y;
  const x2 = br.x, y2 = br.y;
  const x3 = bl.x, y3 = bl.y;
  const dx1 = x1 - x2;
  const dy1 = y1 - y2;
  const dx2 = x3 - x2;
  const dy2 = y3 - y2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-9 || (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9)) {
    return bilerpWarpPoint(tl, tr, br, bl, u, v);
  }
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;
  const denom = g * u + h * v + 1;
  if (Math.abs(denom) < 1e-9) return bilerpWarpPoint(tl, tr, br, bl, u, v);
  return {
    x: (a * u + b * v + c) / denom,
    y: (d * u + e * v + f) / denom,
  };
}

function drawImageTriangle(
  c: Ctx2D,
  image: CanvasImageSource,
  sw: number,
  sh: number,
  s0: LayerWarpPoint,
  s1: LayerWarpPoint,
  s2: LayerWarpPoint,
  d0: LayerWarpPoint,
  d1: LayerWarpPoint,
  d2: LayerWarpPoint,
): void {
  const sx0 = s0.x * sw;
  const sy0 = s0.y * sh;
  const sx1 = s1.x * sw;
  const sy1 = s1.y * sh;
  const sx2 = s2.x * sw;
  const sy2 = s2.y * sh;
  const dx0 = d0.x * sw;
  const dy0 = d0.y * sh;
  const dx1 = d1.x * sw;
  const dy1 = d1.y * sh;
  const dx2 = d2.x * sw;
  const dy2 = d2.y * sh;
  const det = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
  if (Math.abs(det) < 1e-6) return;

  const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / det;
  const c2 = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / det;
  const e = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / det;
  const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / det;
  const d = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / det;
  const f = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / det;

  c.save();
  c.beginPath();
  c.moveTo(dx0, dy0);
  c.lineTo(dx1, dy1);
  c.lineTo(dx2, dy2);
  c.closePath();
  c.clip();
  c.transform(a, b, c2, d, e, f);
  c.drawImage(image, 0, 0, sw, sh);
  c.restore();
}

export function drawWarpedCanvas(
  c: Ctx2D,
  image: CanvasImageSource,
  warp: LayerWarpData | null | undefined,
  w: number,
  h: number,
): void {
  const resolved = resolveLayerWarp(warp);
  if (!resolved.enabled) {
    c.drawImage(image, 0, 0, w, h);
    return;
  }
  const n = resolved.subdivisions;
  const mapPoint = resolved.projection === 'bilinear' ? bilerpWarpPoint : projectiveWarpPoint;
  for (let y = 0; y < n; y++) {
    const v0 = y / n;
    const v1 = (y + 1) / n;
    for (let x = 0; x < n; x++) {
      const u0 = x / n;
      const u1 = (x + 1) / n;
      const s00 = { x: u0, y: v0 };
      const s10 = { x: u1, y: v0 };
      const s11 = { x: u1, y: v1 };
      const s01 = { x: u0, y: v1 };
      const d00 = mapPoint(resolved.tl, resolved.tr, resolved.br, resolved.bl, u0, v0);
      const d10 = mapPoint(resolved.tl, resolved.tr, resolved.br, resolved.bl, u1, v0);
      const d11 = mapPoint(resolved.tl, resolved.tr, resolved.br, resolved.bl, u1, v1);
      const d01 = mapPoint(resolved.tl, resolved.tr, resolved.br, resolved.bl, u0, v1);
      drawImageTriangle(c, image, w, h, s00, s10, s11, d00, d10, d11);
      drawImageTriangle(c, image, w, h, s00, s11, s01, d00, d11, d01);
    }
  }
}

type TextRun = {
  text: string;
  family: string;
};

type TextMetricsLike = {
  width: number;
  actualBoundingBoxAscent?: number;
  actualBoundingBoxDescent?: number;
};

function resolveRenderableFontFamily(fontFamily?: string): string {
  const raw = (fontFamily ?? '').trim();
  if (!raw) return 'Roboto';
  return raw;
}

function forcedSymbolFamilyForChar(ch: string): string | null {
  const cp = ch.codePointAt(0) ?? 0;
  // Miscellaneous Symbols block: includes ☯ (U+262F), ☭ (U+262D), etc.
  if (cp >= 0x2600 && cp <= 0x26ff) return 'Noto Sans Symbols';
  return null;
}

function buildTextRuns(line: string, baseFamily: string): TextRun[] {
  const chars = Array.from(line);
  if (chars.length === 0) return [{ text: '', family: baseFamily }];
  const runs: TextRun[] = [];
  for (const ch of chars) {
    const family = forcedSymbolFamilyForChar(ch) ?? baseFamily;
    const last = runs[runs.length - 1];
    if (last && last.family === family) {
      last.text += ch;
    } else {
      runs.push({ text: ch, family });
    }
  }
  return runs;
}

function buildFontSpec(prefix: string, family: string): string {
  return `${prefix} "${family}", "Roboto", "Noto Sans Symbols", "Noto Sans Symbols 2", sans-serif`;
}

function measureRunsWidth(c: Ctx2D, line: string, fontPrefix: string, baseFamily: string): number {
  if (!line) return 0;
  const runs = buildTextRuns(line, baseFamily);
  let total = 0;
  for (const run of runs) {
    c.font = buildFontSpec(fontPrefix, run.family);
    total += c.measureText(run.text).width;
  }
  return total;
}

/** Greedy character breaks so each piece fits in `maxWidth` when rendered alone. */
function breakWordToFittingSegments(
  c: Ctx2D,
  word: string,
  maxWidth: number,
  fontPrefix: string,
  fontFamily: string,
): string[] {
  const chars = Array.from(word);
  if (chars.length === 0) return [];
  const segs: string[] = [];
  let buf = '';
  for (const ch of chars) {
    const next = buf + ch;
    const wid = measureRunsWidth(c, next, fontPrefix, fontFamily);
    if (wid <= maxWidth || buf.length === 0) buf = next;
    else {
      segs.push(buf);
      buf = ch;
    }
  }
  if (buf) segs.push(buf);
  return segs;
}

/** Split a single-line segment into lines that fit within `maxWidth` (px). */
function wrapParagraphToLines(
  c: Ctx2D,
  paragraph: string,
  maxWidth: number,
  fontPrefix: string,
  fontFamily: string,
): string[] {
  if (paragraph === '') return [''];
  if (!Number.isFinite(maxWidth) || maxWidth <= 4) return [paragraph];

  const words = paragraph.split(/\s+/).filter(w => w.length > 0);
  if (words.length === 0) return [''];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (measureRunsWidth(c, test, fontPrefix, fontFamily) <= maxWidth) {
      current = test;
      continue;
    }
    if (current) {
      lines.push(current);
      current = '';
    }
    if (measureRunsWidth(c, word, fontPrefix, fontFamily) <= maxWidth) {
      current = word;
    } else {
      const segs = breakWordToFittingSegments(c, word, maxWidth, fontPrefix, fontFamily);
      for (let i = 0; i < segs.length - 1; i += 1) {
        lines.push(segs[i]!);
      }
      current = segs[segs.length - 1] ?? '';
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/** Tight vertical ink extents for one line (for top-aligning in the text frame). */
function measureLineVerticalExtents(
  c: Ctx2D,
  line: string,
  fontPrefix: string,
  baseFamily: string,
  fontSize: number,
): { maxAscent: number; maxDescent: number } {
  const runs = buildTextRuns(line, baseFamily);
  let maxAscent = 0;
  let maxDescent = 0;
  for (const run of runs) {
    c.font = buildFontSpec(fontPrefix, run.family);
    const m = c.measureText(run.text) as TextMetricsLike;
    const ascent = typeof m.actualBoundingBoxAscent === 'number' ? m.actualBoundingBoxAscent : 0;
    const descent = typeof m.actualBoundingBoxDescent === 'number' ? m.actualBoundingBoxDescent : 0;
    if (Number.isFinite(ascent)) maxAscent = Math.max(maxAscent, ascent);
    if (Number.isFinite(descent)) maxDescent = Math.max(maxDescent, descent);
  }
  if (maxAscent <= 0 && maxDescent <= 0) {
    maxAscent = fontSize * 0.8;
    maxDescent = fontSize * 0.2;
  }
  return { maxAscent, maxDescent };
}

/** One contiguous same-color slice of a line, indexed by code point position (matches
 *  `buildTextRuns`'s own `Array.from(line)` indexing, so astral chars stay aligned). */
interface LineColorSpan { start: number; end: number; sung: boolean }

/** Mutable position in the flat karaokeWords stream, shared across every line drawn in one
 *  `drawText` call — a word split across a wrapped line boundary just continues on the next line. */
interface KaraokeCursor { wordIdx: number; charOffset: number }

/**
 * Consumes `lineChars` (a line already split into code points) against `karaokeWords`, advancing
 * `cursor` in place. Whitespace merges into the preceding word's span (invisible ink either way);
 * leading whitespace with nothing to attach to gets its own neutral span. If `karaokeWords` runs
 * out before `lineChars` does (stale timing after a text edit), the remainder renders unsung
 * rather than throwing.
 */
function computeLineColorSpans(
  lineChars: string[],
  karaokeWords: { text: string; sung: boolean }[],
  cursor: KaraokeCursor,
): LineColorSpan[] {
  const spans: LineColorSpan[] = [];
  let pos = 0;
  while (pos < lineChars.length) {
    const ch = lineChars[pos]!;
    if (/\s/.test(ch)) {
      const prev = spans[spans.length - 1];
      if (prev) prev.end = pos + 1;
      else spans.push({ start: pos, end: pos + 1, sung: false });
      pos++;
      continue;
    }
    if (cursor.wordIdx >= karaokeWords.length) {
      spans.push({ start: pos, end: lineChars.length, sung: false });
      break;
    }
    const word = karaokeWords[cursor.wordIdx]!;
    const wordChars = Array.from(word.text);
    const remain = wordChars.length - cursor.charOffset;
    if (remain <= 0) {
      cursor.wordIdx++;
      cursor.charOffset = 0;
      continue;
    }
    const take = Math.min(remain, lineChars.length - pos);
    spans.push({ start: pos, end: pos + take, sung: word.sung });
    pos += take;
    cursor.charOffset += take;
    if (cursor.charOffset >= wordChars.length) {
      cursor.wordIdx++;
      cursor.charOffset = 0;
    }
  }
  return spans;
}

function drawLineWithRuns(
  c: Ctx2D,
  line: string,
  x: number,
  baselineY: number,
  textAlign: 'left' | 'center' | 'right',
  fontPrefix: string,
  baseFamily: string,
  mode: 'fill' | 'stroke',
  colorSpans?: LineColorSpan[],
  textColor?: string,
  highlightColor?: string,
): void {
  const runs = buildTextRuns(line, baseFamily);
  const widths: number[] = [];
  for (const run of runs) {
    c.font = buildFontSpec(fontPrefix, run.family);
    widths.push(c.measureText(run.text).width);
  }

  const totalWidth = widths.reduce((sum, width) => sum + width, 0);
  let cursorX = x;
  if (textAlign === 'center') cursorX = x - totalWidth / 2;
  else if (textAlign === 'right') cursorX = x - totalWidth;

  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';

  if (mode === 'fill' && colorSpans && colorSpans.length > 0) {
    let runCharOffset = 0;
    for (let i = 0; i < runs.length; i += 1) {
      c.font = buildFontSpec(fontPrefix, runs[i].family);
      const runChars = Array.from(runs[i].text);
      let localPos = 0;
      while (localPos < runChars.length) {
        const globalPos = runCharOffset + localPos;
        const span = colorSpans.find(s => globalPos >= s.start && globalPos < s.end);
        const spanEnd = span ? Math.min(span.end - runCharOffset, runChars.length) : runChars.length;
        const chunk = runChars.slice(localPos, spanEnd).join('');
        c.fillStyle = span?.sung ? (highlightColor ?? textColor ?? '#ffffff') : (textColor ?? '#ffffff');
        c.fillText(chunk, cursorX, baselineY);
        cursorX += c.measureText(chunk).width;
        localPos = spanEnd;
      }
      runCharOffset += runChars.length;
    }
    return;
  }

  for (let i = 0; i < runs.length; i += 1) {
    c.font = buildFontSpec(fontPrefix, runs[i].family);
    if (mode === 'stroke') c.strokeText(runs[i].text, cursorX, baselineY);
    else c.fillText(runs[i].text, cursorX, baselineY);
    cursorX += widths[i];
  }
}

/**
 * Render a text layer into any compatible 2D canvas context. Pulse is no longer this function's
 * concern (migration phase 6) — it's the generic `PulseProcessor` chain step, applied to whatever
 * buffer this drew into, same as every other generator except shape.
 */
export function drawText(
  c: Ctx2D,
  layer: TextLayerData,
  w: number,
  h: number,
): void {
  const text = layer.text ?? '';
  if (!text) return;

  const p = layer.textParams ?? {};

  const tf = resolveTextFrame(layer.textFrame);
  const fx = tf.x * w;
  const fy = tf.y * h;
  const fw = tf.w * w;
  const fh = tf.h * h;

  const unit = Math.min(w, h) / 1080;
  const fontSize = Math.round((typeof p.fontSize === 'number' ? p.fontSize : 64) * unit);
  const fontFamily = resolveRenderableFontFamily(p.fontFamily as string | undefined);
  const fontParts: string[] = [];
  if (p.fontStyle === 'italic') fontParts.push('italic');
  if (p.fontWeight === 'bold') fontParts.push('bold');
  fontParts.push(`${fontSize}px`);
  const fontPrefix = fontParts.join(' ');

  const innerW = Math.max(1, fw);
  const innerFx = fx;
  const textAlign = (p.textAlign as 'left' | 'center' | 'right' | undefined) ?? 'center';
  const anchorX = textAlign === 'left'
    ? innerFx
    : textAlign === 'right'
      ? innerFx + innerW
      : innerFx + innerW / 2;

  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const p of paragraphs) {
    const wrapped = wrapParagraphToLines(c, p, innerW, fontPrefix, fontFamily);
    lines.push(...wrapped);
  }

  const lineHeight = fontSize * resolveTextLineHeight(layer);
  const x = anchorX;
  const lineBaselines: number[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const { maxAscent } = measureLineVerticalExtents(c, lines[i]!, fontPrefix, fontFamily, fontSize);
    if (i === 0) lineBaselines.push(fy + maxAscent);
    else lineBaselines.push(lineBaselines[i - 1]! + lineHeight);
  }

  c.save();
  const strokeEnabled = !!p.textStrokeEnabled;
  const strokeColor = (p.textStrokeColor as string | undefined) ?? '#000000';
  const strokeOpacity = typeof p.textStrokeOpacity === 'number' ? p.textStrokeOpacity : 1;
  const strokeWidthBase = typeof p.textStrokeWidth === 'number' ? p.textStrokeWidth : 3;
  const textColor = (p.textColor as string | undefined) ?? '#ffffff';

  const strokeMargin = strokeEnabled
    ? Math.max(1, strokeWidthBase * unit) / 2
    : 0;
  c.beginPath();
  c.rect(fx - strokeMargin, fy - strokeMargin, fw + strokeMargin * 2, fh + strokeMargin * 2);
  c.clip();

  c.textAlign = textAlign;

  if (strokeEnabled) {
    c.strokeStyle = toRgba(strokeColor, strokeOpacity);
    c.lineWidth = Math.max(1, strokeWidthBase * unit);
    c.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      drawLineWithRuns(c, lines[i], x, lineBaselines[i]!, textAlign, fontPrefix, fontFamily, 'stroke');
    }
  }

  c.fillStyle = textColor;
  const karaokeWords = layer.karaokeWords;
  const karaokeCursor: KaraokeCursor = { wordIdx: 0, charOffset: 0 };
  for (let i = 0; i < lines.length; i++) {
    const colorSpans = karaokeWords && karaokeWords.length > 0
      ? computeLineColorSpans(Array.from(lines[i]!), karaokeWords, karaokeCursor)
      : undefined;
    drawLineWithRuns(c, lines[i], x, lineBaselines[i]!, textAlign, fontPrefix, fontFamily, 'fill', colorSpans, textColor, layer.karaokeHighlightColor);
  }

  const textDecoration = (p.textDecoration as 'none' | 'underline' | 'line-through' | undefined) ?? 'none';
  if (textDecoration !== 'none') {
    const decorLineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const baseline = lineBaselines[i]!;
      const lineRuns = buildTextRuns(lines[i], fontFamily);
      let tw = 0;
      for (const run of lineRuns) {
        c.font = buildFontSpec(fontPrefix, run.family);
        tw += c.measureText(run.text).width;
      }
      let lx = x;
      if (textAlign === 'center') lx = x - tw / 2;
      else if (textAlign === 'right') lx = x - tw;
      const decorY = textDecoration === 'underline'
        ? baseline + fontSize * 0.15
        : baseline - fontSize * 0.35;
      if (strokeEnabled) {
        c.strokeStyle = toRgba(strokeColor, strokeOpacity);
        c.lineWidth = decorLineWidth + Math.max(1, strokeWidthBase * unit);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(lx, decorY);
        c.lineTo(lx + tw, decorY);
        c.stroke();
      }
      c.strokeStyle = textColor;
      c.lineWidth = decorLineWidth;
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(lx, decorY);
      c.lineTo(lx + tw, decorY);
      c.stroke();
    }
  }

  c.restore();
}

const SHAPE_REPEAT_MAX = 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Normalized rect (0–1 within layer width/height) for the image clip mask AABB when exactly
 * one mask cell is shown — matches `applyImageShapeClip` centering. Used by the editor overlay.
 */
export function getImageClipMaskSingleCellNormRect(
  layer: ImageClipMaskLayerData,
  lw: number,
  lh: number,
): { nx: number; ny: number; nw: number; nh: number } | null {
  if (!isImageClipMaskActive(layer)) return null;
  const repeat = layer.imageClipRepeat ?? {};
  const repeatCount = clamp(Math.round(repeat.repeatCount ?? 1), 1, SHAPE_REPEAT_MAX);
  if (repeatCount !== 1) return null;
  const { hx, hy } = getImageClipMaskHalfAxes(layer, lw, lh);
  const nw = (2 * hx) / lw;
  const nh = (2 * hy) / lh;
  return { nx: 0.5 - nw / 2, ny: 0.5 - nh / 2, nw, nh };
}

function drawRoundedRectPath(
  c: Ctx2D,
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius: number,
): void {
  const maxRadius = Math.min(width, height) / 2;
  const r = clamp(cornerRadius, 0, maxRadius);
  if (r <= 0.001) {
    c.rect(x, y, width, height);
    return;
  }
  c.moveTo(x + r, y);
  c.lineTo(x + width - r, y);
  c.quadraticCurveTo(x + width, y, x + width, y + r);
  c.lineTo(x + width, y + height - r);
  c.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  c.lineTo(x + r, y + height);
  c.quadraticCurveTo(x, y + height, x, y + height - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
}

function drawHeartPath(c: Ctx2D, widthPx: number, heightPx: number): void {
  const hw = widthPx / 2;
  const hh = heightPx / 2;
  const notchY = -hh * 0.18;
  const tipY = hh * 0.92;

  c.moveTo(0, notchY);
  c.bezierCurveTo(hw * 0.14, -hh * 0.46, hw * 0.62, -hh * 0.44, hw * 0.68, -hh * 0.06);
  c.bezierCurveTo(hw * 0.74, hh * 0.22, hw * 0.36, hh * 0.48, 0, tipY);
  c.bezierCurveTo(-hw * 0.36, hh * 0.48, -hw * 0.74, hh * 0.22, -hw * 0.68, -hh * 0.06);
  c.bezierCurveTo(-hw * 0.62, -hh * 0.44, -hw * 0.14, -hh * 0.46, 0, notchY);
  c.closePath();
}

/** Dash segment lengths scaled to stroke width, so the pattern stays proportional at any thickness. */
function buildStrokeDashSegments(strokeDash: string, strokeWidthPx: number): number[] {
  switch (strokeDash) {
    case 'dashed':
      return [strokeWidthPx * 3, strokeWidthPx * 2];
    case 'dotted':
      return [strokeWidthPx * 0.01, strokeWidthPx * 2];
    case 'dashDot':
      return [strokeWidthPx * 3, strokeWidthPx * 1.5, strokeWidthPx * 0.01, strokeWidthPx * 1.5];
    default:
      return [];
  }
}

function drawShapePath(
  c: Ctx2D,
  kind: ShapeKind,
  widthPx: number,
  heightPx: number,
  cornerRadiusPx: number,
  polygonSides: number,
): void {
  const hw = widthPx / 2;
  const hh = heightPx / 2;
  switch (kind) {
    case 'ellipse':
      c.ellipse(0, 0, Math.max(0.5, hw), Math.max(0.5, hh), 0, 0, Math.PI * 2);
      break;
    case 'heart':
      drawHeartPath(c, widthPx, heightPx);
      break;
    case 'line':
      c.moveTo(-hw, 0);
      c.lineTo(hw, 0);
      break;
    case 'star': {
      const outerRx = Math.max(0.5, hw);
      const outerRy = Math.max(0.5, hh);
      const innerRatio = 0.5;
      const innerRx = outerRx * innerRatio;
      const innerRy = outerRy * innerRatio;
      const points = 5;
      for (let i = 0; i < points * 2; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / points;
        const rx = i % 2 === 0 ? outerRx : innerRx;
        const ry = i % 2 === 0 ? outerRy : innerRy;
        const x = Math.cos(angle) * rx;
        const y = Math.sin(angle) * ry;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
      break;
    }
    case 'polygon': {
      const sides = clamp(Math.round(polygonSides), 3, 16);
      const rx = Math.max(0.5, hw);
      const ry = Math.max(0.5, hh);
      for (let i = 0; i < sides; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
        const x = Math.cos(angle) * rx;
        const y = Math.sin(angle) * ry;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
      break;
    }
    case 'rect':
    default:
      drawRoundedRectPath(c, -hw, -hh, widthPx, heightPx, cornerRadiusPx);
      break;
  }
}

/**
 * Intersects the current clipping region with a shape mask in layer space (origin top-left).
 * Uses geometry / repeat / stroke width like the shape layer, but the mask never reacts to
 * audio — clip bounds stay fixed frame-to-frame.
 * Caller must already have `save()`'d; pair with `restore()` after drawing the image.
 * For pulse+crop offscreen drawing, pass the layer-center in the current coordinate system
 * (after `translate(-cropLeft*lw, -cropTop*lh)` that is `(lw/2 - cropLeft*lw, lh/2 - cropTop*lh)`).
 * @param _audioData kept for call-site compatibility; ignored.
 */
export function applyImageShapeClip(
  c: Ctx2D,
  layer: ImageClipMaskLayerData,
  lw: number,
  lh: number,
  _audioData: AudioData | null,
  centerX: number = lw / 2,
  centerY: number = lh / 2,
): void {
  if (!isImageClipMaskActive(layer)) return;
  const kind = layer.imageClipShapeKind;
  if (!kind || !isShapeKind(kind)) return;

  const unit = Math.min(lw, lh) / 1080;
  const geometry = layer.imageClipGeometry ?? {};
  const style = layer.imageClipStyle ?? {};
  const repeat = layer.imageClipRepeat ?? {};

  const baseWidthPx = Math.max(1, (geometry.width ?? 200) * unit);
  const baseHeightPx = Math.max(1, (geometry.height ?? 200) * unit);
  const baseCornerRadiusPx = Math.max(0, (geometry.cornerRadius ?? 0) * unit);
  const polygonSides = geometry.sides ?? 5;

  const repeatCount = clamp(Math.round(repeat.repeatCount ?? 1), 1, SHAPE_REPEAT_MAX);
  const layout: ShapeLayout = repeat.layout ?? 'grid';
  const gapXPx = (repeat.gapX ?? 12) * unit;
  const gapYPx = (repeat.gapY ?? 12) * unit;
  const radialRadiusPx = (repeat.radialRadius ?? 25) * unit;
  const radialStartAngleDeg = repeat.radialStartAngle ?? 0;
  const offsets = buildShapeOffsets(
    repeatCount,
    layout,
    baseWidthPx,
    baseHeightPx,
    gapXPx,
    gapYPx,
    radialRadiusPx,
    radialStartAngleDeg,
  );

  const isLine = kind === 'line';

  const widthPx = baseWidthPx;
  const heightPx = baseHeightPx;
  const cornerRadiusPx = baseCornerRadiusPx;
  const strokeWidthPx = Math.max(0.5, (style.strokeWidth ?? 4) * unit);

  c.translate(centerX, centerY);
  c.beginPath();
  for (const offset of offsets) {
    c.save();
    c.translate(offset.x, offset.y);
    if (isLine) {
      const bandH = Math.max(2, strokeWidthPx);
      const bandW = Math.max(2, widthPx);
      drawRoundedRectPath(c, -bandW / 2, -bandH / 2, bandW, bandH, 0);
    } else {
      drawShapePath(c, kind, widthPx, heightPx, cornerRadiusPx, polygonSides);
    }
    c.restore();
  }
  c.clip();
  c.translate(-centerX, -centerY);
}

function buildShapeOffsets(
  count: number,
  layout: ShapeLayout,
  widthPx: number,
  heightPx: number,
  gapXPx: number,
  gapYPx: number,
  radialRadiusPx: number,
  radialStartAngleDeg: number,
): Array<{ x: number; y: number }> {
  if (count <= 1) return [{ x: 0, y: 0 }];
  if (layout === 'radial') {
    const radius = Math.max(0, radialRadiusPx);
    const start = (radialStartAngleDeg * Math.PI) / 180;
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < count; i++) {
      const angle = start + (i * Math.PI * 2) / count;
      out.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    return out;
  }

  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const stepX = Math.max(1, widthPx + gapXPx);
  const stepY = Math.max(1, heightPx + gapYPx);
  const startX = -((cols - 1) * stepX) / 2;
  const startY = -((rows - 1) * stepY) / 2;
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    out.push({
      x: startX + col * stepX,
      y: startY + row * stepY,
    });
  }
  return out;
}

/** `shapeKind` is the generator discriminator (like `effect: EffectName`); `shapeParams` is the
 * flat params bag (`SHAPE_PARAMS_SCHEMA`, `./shapeSchema.ts`) — unrelated to `ShapeLayerData`
 * above, which is still the nested shape `imageClip*` fields reuse for the image-clip-mask
 * feature (a different, still-nested-shaped feature, not migrated by this). */
export interface ShapeGeneratorLayer {
  shapeKind?: ShapeKind;
  shapeParams?: Record<string, unknown>;
}

function numOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function drawShape(
  c: Ctx2D,
  layer: ShapeGeneratorLayer,
  w: number,
  h: number,
  audioData: AudioData | null,
): void {
  const kind: ShapeKind = layer.shapeKind ?? 'rect';
  const unit = Math.min(w, h) / 1080;

  const p = layer.shapeParams ?? {};

  const baseWidthPx = Math.max(1, numOr(p.width, 35) * unit);
  const baseHeightPx = Math.max(1, numOr(p.height, 35) * unit);
  const baseCornerRadiusPx = Math.max(0, numOr(p.cornerRadius, 0) * unit);
  const polygonSides = numOr(p.sides, 5);
  const lineCap: ShapeLineCap = (p.lineCap as ShapeLineCap | undefined) ?? 'round';
  const strokeDash = (p.strokeDash as string | undefined) ?? 'solid';

  const repeatCount = clamp(Math.round(numOr(p.repeatCount, 1)), 1, SHAPE_REPEAT_MAX);
  const layout: ShapeLayout = (p.layout as ShapeLayout | undefined) ?? 'grid';

  const gapXPx = numOr(p.gapX, 12) * unit;
  const gapYPx = numOr(p.gapY, 12) * unit;
  const radialRadiusPx = numOr(p.radialRadius, 25) * unit;
  const radialStartAngleDeg = numOr(p.radialStartAngle, 0);
  const offsets = buildShapeOffsets(
    repeatCount,
    layout,
    baseWidthPx,
    baseHeightPx,
    gapXPx,
    gapYPx,
    radialRadiusPx,
    radialStartAngleDeg,
  );

  const pulseMode: ShapePulseMode = (p.pulseMode as ShapePulseMode | undefined) ?? 'scale';
  const pulseAmount = clamp(numOr(p.pulseAmount, 0.3), 0, 2);
  const pulseFactor = computePulseScale(audioData, pulseAmount, pulseMode !== 'none');
  const pulseResponse = Math.max(0, pulseFactor - 1);

  const isLine = kind === 'line';
  let renderMode: ShapeRenderMode = (p.renderMode as ShapeRenderMode | undefined) ?? 'fill+stroke';
  if (isLine && renderMode === 'fill') renderMode = 'stroke';

  const canFill = renderMode === 'fill' || renderMode === 'fill+stroke';
  const canStroke = renderMode === 'stroke' || renderMode === 'fill+stroke' || isLine;

  const widthPx = baseWidthPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const heightPx = baseHeightPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const cornerRadiusPx = baseCornerRadiusPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const strokePulseFactor = 1 + pulseResponse * 4.5;
  const strokeWidthPx = Math.max(
    0.5,
    numOr(p.strokeWidth, 4) * unit * (pulseMode === 'strokeWidth' ? strokePulseFactor : 1),
  );

  const baseFillOpacity = clamp(numOr(p.fillOpacity, 0.18), 0, 1);
  const fillPulseMix = clamp(pulseResponse * 2.2, 0, 1);
  const fillOpacity = clamp(
    pulseMode === 'fillOpacity'
      ? baseFillOpacity + (1 - baseFillOpacity) * fillPulseMix
      : baseFillOpacity,
    0,
    1,
  );
  const strokeOpacity = clamp(numOr(p.strokeOpacity, 1), 0, 1);
  const fillColor = (p.fillColor as string | undefined) ?? '#ffffff';
  const strokeColor = (p.strokeColor as string | undefined) ?? '#ffffff';

  c.save();
  c.translate(w / 2, h / 2);
  for (const offset of offsets) {
    c.save();
    c.translate(offset.x, offset.y);
    c.beginPath();
    drawShapePath(c, kind, widthPx, heightPx, cornerRadiusPx, polygonSides);

    if (canFill && !isLine) {
      c.fillStyle = toRgba(fillColor, fillOpacity);
      c.fill();
    }
    if (canStroke) {
      c.strokeStyle = toRgba(strokeColor, strokeOpacity);
      c.lineWidth = strokeWidthPx;
      c.lineCap = lineCap;
      c.lineJoin = 'round';
      c.setLineDash(buildStrokeDashSegments(strokeDash, strokeWidthPx));
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}
