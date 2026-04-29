import type { Ctx2D } from './canvas.js';
import type { AudioData } from './audioData.js';

// ── Minimal layer types ───────────────────────────────────────────────────────

/** Fields used by drawText — structural subset of any Layer type. */
export interface TextLayerData {
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textColor?: string;
  textDecoration?: 'none' | 'underline' | 'line-through';
  textStrokeEnabled?: boolean;
  textStrokeColor?: string;
  textStrokeOpacity?: number;
  textStrokeWidth?: number;
  textAlign?: 'left' | 'center' | 'right';
  pulse?: boolean;
  pulseIntensity?: number;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon' | 'heart' | 'star';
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

export type FitMode = 'contain' | 'cover' | 'fill' | 'none' | undefined;

export interface LayerPostFxData {
  postFx?: {
    blurPx?: number;
    brightness?: number;
  };
}

export interface LayerAudioOverrideData {
  layerSensitivity?: number;
  layerSmoothing?: number;
}

export function computePulseScale(
  audioData: Pick<AudioData, 'energy' | 'isBeat'> | null,
  intensity: number,
  enabled = true,
): number {
  if (!enabled || !audioData) return 1;
  return 1 + audioData.energy * intensity * 0.3 * (audioData.isBeat ? 1.5 : 1);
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

/**
 * Build a CSS-like canvas filter string for per-layer post-processing.
 * Returns null when filter is neutral and should be skipped.
 */
export function buildLayerPostFxFilter(layer: LayerPostFxData): string | null {
  const blurPx = typeof layer.postFx?.blurPx === 'number'
    ? Math.max(0, Math.min(64, layer.postFx.blurPx))
    : 0;
  const brightness = typeof layer.postFx?.brightness === 'number'
    ? Math.max(0, Math.min(3, layer.postFx.brightness))
    : 1;

  const parts: string[] = [];
  if (blurPx > 0.001) parts.push(`blur(${blurPx.toFixed(3)}px)`);
  if (Math.abs(brightness - 1) >= 0.001) parts.push(`brightness(${brightness.toFixed(3)})`);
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
    beatStrength: cl(data.beatStrength),
    feltImpact: data.feltImpact,
    feltHit: data.feltHit,
    feltHitStrength: data.feltHitStrength,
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
    beatStrength: lerp(prev.beatStrength, next.beatStrength),
    // Fast attack + medium-short release: keep hits visible without getting too sticky.
    feltImpact: Math.max(next.feltImpact, prev.feltImpact * 0.62),
    feltHit: next.feltHit,
    feltHitStrength: Math.max(next.feltHitStrength, prev.feltHitStrength * 0.35),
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
export function applyTransform(c: Ctx2D, t: TransformData, w: number, h: number): void {
  const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale, scaleX, scaleY } = t;
  const ox = (offsetX / 100) * (w / 2);
  const oy = (offsetY / 100) * (h / 2);
  c.translate(w / 2 + ox, h / 2 + oy);
  c.rotate((rotation * Math.PI) / 180);
  const sx = scale * scaleX * (mirrorX ? -1 : 1);
  const sy = scale * scaleY * (mirrorY ? -1 : 1);
  c.scale(sx, sy);
  c.translate(-w / 2, -h / 2);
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

function drawLineWithRuns(
  c: Ctx2D,
  line: string,
  x: number,
  y: number,
  textAlign: 'left' | 'center' | 'right',
  fontPrefix: string,
  fontSize: number,
  baseFamily: string,
  mode: 'fill' | 'stroke',
): void {
  const runs = buildTextRuns(line, baseFamily);
  const widths: number[] = [];
  let maxAscent = 0;
  let maxDescent = 0;

  for (const run of runs) {
    c.font = buildFontSpec(fontPrefix, run.family);
    const m = c.measureText(run.text) as TextMetricsLike;
    widths.push(m.width);
    const ascent = typeof m.actualBoundingBoxAscent === 'number' ? m.actualBoundingBoxAscent : 0;
    const descent = typeof m.actualBoundingBoxDescent === 'number' ? m.actualBoundingBoxDescent : 0;
    if (Number.isFinite(ascent)) maxAscent = Math.max(maxAscent, ascent);
    if (Number.isFinite(descent)) maxDescent = Math.max(maxDescent, descent);
  }
  if (maxAscent <= 0 && maxDescent <= 0) {
    // Fallback when renderer does not expose actual bounding boxes.
    maxAscent = fontSize * 0.8;
    maxDescent = fontSize * 0.2;
  }

  const totalWidth = widths.reduce((sum, width) => sum + width, 0);
  let cursorX = x;
  if (textAlign === 'center') cursorX = x - totalWidth / 2;
  else if (textAlign === 'right') cursorX = x - totalWidth;

  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const baselineY = y + (maxAscent - maxDescent) / 2;
  for (let i = 0; i < runs.length; i += 1) {
    c.font = buildFontSpec(fontPrefix, runs[i].family);
    if (mode === 'stroke') c.strokeText(runs[i].text, cursorX, baselineY);
    else c.fillText(runs[i].text, cursorX, baselineY);
    cursorX += widths[i];
  }
}

/**
 * Render a text layer into any compatible 2D canvas context.
 * When `audioData` is null (e.g. for static cache rendering) pulse is disabled.
 */
export function drawText(
  c: Ctx2D,
  layer: TextLayerData,
  w: number,
  h: number,
  audioData: AudioData | null,
): void {
  const text = layer.text ?? '';
  if (!text) return;

  const fontSize = Math.round((layer.fontSize ?? 64) * (h / 1080));
  const fontFamily = resolveRenderableFontFamily(layer.fontFamily);
  const fontParts: string[] = [];
  if (layer.fontStyle === 'italic') fontParts.push('italic');
  if (layer.fontWeight === 'bold') fontParts.push('bold');
  fontParts.push(`${fontSize}px`);
  const fontPrefix = fontParts.join(' ');

  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const textAlign = layer.textAlign ?? 'center';

  const x = w / 2;
  const y = h / 2;

  const pulseScale = computePulseScale(audioData, layer.pulseIntensity ?? 0.3, layer.pulse);
  if (pulseScale !== 1) {
    c.save();
    c.translate(x, y);
    c.scale(pulseScale, pulseScale);
    c.translate(-x, -y);
  }

  c.textAlign = textAlign;

  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  if (layer.textStrokeEnabled) {
    c.strokeStyle = toRgba(layer.textStrokeColor ?? '#000000', layer.textStrokeOpacity ?? 1);
    c.lineWidth = Math.max(1, (layer.textStrokeWidth ?? 3) * (h / 1080));
    c.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      drawLineWithRuns(c, lines[i], x, startY + i * lineHeight, textAlign, fontPrefix, fontSize, fontFamily, 'stroke');
    }
  }

  c.fillStyle = layer.textColor ?? '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    drawLineWithRuns(c, lines[i], x, startY + i * lineHeight, textAlign, fontPrefix, fontSize, fontFamily, 'fill');
  }

  const textDecoration = layer.textDecoration ?? 'none';
  if (textDecoration !== 'none') {
    const decorLineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const lineY = startY + i * lineHeight;
      const lineRuns = buildTextRuns(lines[i], fontFamily);
      let tw = 0;
      for (const run of lineRuns) {
        c.font = buildFontSpec(fontPrefix, run.family);
        tw += c.measureText(run.text).width;
      }
      let lx = x;
      if (textAlign === 'center') lx = x - tw / 2;
      else if (textAlign === 'right') lx = x - tw;
      const decorY = textDecoration === 'underline' ? lineY + fontSize * 0.55 : lineY;
      if (layer.textStrokeEnabled) {
        c.strokeStyle = toRgba(layer.textStrokeColor ?? '#000000', layer.textStrokeOpacity ?? 1);
        c.lineWidth = decorLineWidth + Math.max(1, (layer.textStrokeWidth ?? 3) * (h / 1080));
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(lx, decorY);
        c.lineTo(lx + tw, decorY);
        c.stroke();
      }
      c.strokeStyle = layer.textColor ?? '#ffffff';
      c.lineWidth = decorLineWidth;
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(lx, decorY);
      c.lineTo(lx + tw, decorY);
      c.stroke();
    }
  }

  if (pulseScale !== 1) c.restore();
}

const SHAPE_REPEAT_MAX = 1000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

export function drawShape(
  c: Ctx2D,
  layer: ShapeLayerData,
  w: number,
  h: number,
  audioData: AudioData | null,
): void {
  const kind: ShapeKind = layer.shapeKind ?? 'rect';
  const unit = h / 1080;

  const geometry = layer.shapeGeometry ?? {};
  const style = layer.shapeStyle ?? {};
  const repeat = layer.shapeRepeat ?? {};
  const shapeAudio = layer.shapeAudio ?? {};

  const baseWidthPx = Math.max(1, (geometry.width ?? 35) * unit);
  const baseHeightPx = Math.max(1, (geometry.height ?? 35) * unit);
  const baseCornerRadiusPx = Math.max(0, (geometry.cornerRadius ?? 0) * unit);
  const polygonSides = geometry.sides ?? 5;
  const lineCap: ShapeLineCap = geometry.lineCap ?? 'round';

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

  const pulseMode: ShapePulseMode = shapeAudio.pulseMode ?? 'scale';
  const pulseAmount = clamp(shapeAudio.pulseAmount ?? 0.3, 0, 2);
  const pulseFactor = computePulseScale(audioData, pulseAmount, pulseMode !== 'none');
  const pulseResponse = Math.max(0, pulseFactor - 1);

  const isLine = kind === 'line';
  let renderMode: ShapeRenderMode = style.renderMode ?? 'fill+stroke';
  if (isLine && renderMode === 'fill') renderMode = 'stroke';

  const canFill = renderMode === 'fill' || renderMode === 'fill+stroke';
  const canStroke = renderMode === 'stroke' || renderMode === 'fill+stroke' || isLine;

  const widthPx = baseWidthPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const heightPx = baseHeightPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const cornerRadiusPx = baseCornerRadiusPx * (pulseMode === 'scale' ? pulseFactor : 1);
  const strokePulseFactor = 1 + pulseResponse * 4.5;
  const strokeWidthPx = Math.max(
    0.5,
    (style.strokeWidth ?? 4) * unit * (pulseMode === 'strokeWidth' ? strokePulseFactor : 1),
  );

  const baseFillOpacity = clamp(style.fillOpacity ?? 0.18, 0, 1);
  const fillPulseMix = clamp(pulseResponse * 2.2, 0, 1);
  const fillOpacity = clamp(
    pulseMode === 'fillOpacity'
      ? baseFillOpacity + (1 - baseFillOpacity) * fillPulseMix
      : baseFillOpacity,
    0,
    1,
  );
  const strokeOpacity = clamp(style.strokeOpacity ?? 1, 0, 1);
  const fillColor = style.fillColor ?? '#ffffff';
  const strokeColor = style.strokeColor ?? '#ffffff';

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
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}
