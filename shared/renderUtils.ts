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
 * clamped to [0, 1] (waveform stays in [-1, 1]).
 * When sensitivity === 1 the original object is returned unchanged.
 */
export function scaleAudioData(data: AudioData, sensitivity: number): AudioData {
  if (sensitivity === 1) return data;
  const s = sensitivity;
  const cl = (v: number) => Math.max(0, Math.min(1, v * s));
  const scaleF32 = (arr: Float32Array) => {
    const out = new Float32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = Math.max(-1, Math.min(1, arr[i] * s));
    return out;
  };
  return {
    ...data,
    frequencies: scaleF32(data.frequencies),
    waveform: scaleF32(data.waveform),
    bass: cl(data.bass), mid: cl(data.mid), treble: cl(data.treble),
    subBass: cl(data.subBass), presence: cl(data.presence), air: cl(data.air),
    energy: cl(data.energy), energySmoothed: cl(data.energySmoothed),
    spectralFlux: cl(data.spectralFlux),
    onsetStrength: cl(data.onsetStrength),
    kick: cl(data.kick), snare: cl(data.snare), hat: cl(data.hat),
    beatStrength: cl(data.beatStrength),
  };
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
    bass: lerp(prev.bass, next.bass), mid: lerp(prev.mid, next.mid), treble: lerp(prev.treble, next.treble),
    subBass: lerp(prev.subBass, next.subBass), presence: lerp(prev.presence, next.presence), air: lerp(prev.air, next.air),
    energy: lerp(prev.energy, next.energy), energySmoothed: lerp(prev.energySmoothed, next.energySmoothed),
    spectralCentroid: lerp(prev.spectralCentroid, next.spectralCentroid),
    spectralFlux: lerp(prev.spectralFlux, next.spectralFlux),
    onsetStrength: lerp(prev.onsetStrength, next.onsetStrength),
    kick: lerp(prev.kick, next.kick), snare: lerp(prev.snare, next.snare), hat: lerp(prev.hat, next.hat),
    beatStrength: lerp(prev.beatStrength, next.beatStrength),
  };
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
  const fontFamily = layer.fontFamily ?? 'Arial';
  const fontParts: string[] = [];
  if (layer.fontStyle === 'italic') fontParts.push('italic');
  if (layer.fontWeight === 'bold') fontParts.push('bold');
  // Include Roboto as a Cyrillic fallback. On the server Roboto is always
  // pre-registered; in the browser it's skipped if not loaded and the browser
  // falls through to system fonts — same behaviour as before.
  fontParts.push(`${fontSize}px`, `"${fontFamily}", "Roboto", sans-serif`);

  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const textAlign = layer.textAlign ?? 'center';

  const x = w / 2;
  const y = h / 2;

  const pulseScale = (layer.pulse && audioData)
    ? 1 + audioData.energy * (layer.pulseIntensity ?? 0.3) * 0.3 * (audioData.isBeat ? 1.5 : 1.0)
    : 1;
  if (pulseScale !== 1) {
    c.save();
    c.translate(x, y);
    c.scale(pulseScale, pulseScale);
    c.translate(-x, -y);
  }

  c.font = fontParts.join(' ');
  c.textAlign = textAlign;
  c.textBaseline = 'middle';

  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  if (layer.textStrokeEnabled) {
    c.strokeStyle = toRgba(layer.textStrokeColor ?? '#000000', layer.textStrokeOpacity ?? 1);
    c.lineWidth = Math.max(1, (layer.textStrokeWidth ?? 3) * (h / 1080));
    c.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      c.strokeText(lines[i], x, startY + i * lineHeight);
    }
  }

  c.fillStyle = layer.textColor ?? '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    c.fillText(lines[i], x, startY + i * lineHeight);
  }

  const textDecoration = layer.textDecoration ?? 'none';
  if (textDecoration !== 'none') {
    const decorLineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const lineY = startY + i * lineHeight;
      const tw = c.measureText(lines[i]).width;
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
