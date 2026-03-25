import { createCanvas, type Image, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { AudioData } from './analyzer.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import type { Layer, Transform } from './types.js';
import { NeonGridEffect } from './effects/NeonGridEffect.js';
import { HypnoVortex } from './effects/HypnoVortex.js';

export type { Layer };
export type EffectName = 'spectrum' | 'waveform' | 'circular' | 'neongrid' | 'hypnovortex';

export interface RenderSettings {
  layers: Layer[];
  transform: Transform;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
}

const effectInstances = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
  neongrid: new NeonGridEffect(),
  hypnovortex: new HypnoVortex(),

};

/**
 * Compute the trail alpha from FPS — same formula as OfflineRenderWorker.
 * Higher FPS = lighter trails to maintain consistent visual decay.
 */
function trailAlpha(fps: number): number {
  return 1 - Math.pow(0.15, 60 / fps);
}

function toRgba(color: string, alpha: number): string {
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
 * Render one frame into the given canvas context.
 * Applies the background trail, transform, and all layers in order.
 */
function drawImageLayer(
  ctx: SKRSContext2D,
  img: Image,
  layer: Layer,
  audioData: AudioData,
  width: number,
  height: number,
): void {
  const imgW = img.width;
  const imgH = img.height;
  const fit = layer.fit ?? 'contain';

  let dx: number, dy: number, dw: number, dh: number;
  switch (fit) {
    case 'contain': {
      const s = Math.min(width / imgW, height / imgH);
      dw = imgW * s; dh = imgH * s;
      dx = (width - dw) / 2; dy = (height - dh) / 2;
      break;
    }
    case 'cover': {
      const s = Math.max(width / imgW, height / imgH);
      dw = imgW * s; dh = imgH * s;
      dx = (width - dw) / 2; dy = (height - dh) / 2;
      break;
    }
    case 'none':
      dx = (width - imgW) / 2; dy = (height - imgH) / 2;
      dw = imgW; dh = imgH;
      break;
    default: // 'fill'
      dx = 0; dy = 0; dw = width; dh = height;
  }

  const intensity = layer.pulseIntensity ?? 0.3;
  const pulseScale = layer.pulse
    ? 1 + audioData.energy * intensity * 0.3 * (audioData.isBeat ? 1.5 : 1.0)
    : 1;

  if (pulseScale !== 1) {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-width / 2, -height / 2);
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  if (pulseScale !== 1) ctx.restore();
}

function drawText(
  ctx: SKRSContext2D,
  layer: Layer,
  w: number,
  h: number,
  audioData: AudioData,
): void {
  const text = layer.text ?? '';
  if (!text) return;

  const fontSize = Math.round((layer.fontSize ?? 64) * (h / 1080));
  const fontFamily = layer.fontFamily ?? 'Arial';
  const fontParts: string[] = [];
  if (layer.fontStyle === 'italic') fontParts.push('italic');
  if (layer.fontWeight === 'bold') fontParts.push('bold');
  fontParts.push(`${fontSize}px`, `"${fontFamily}"`);

  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const textAlign = layer.textAlign ?? 'center';

  ctx.font = fontParts.join(' ');
  ctx.textAlign = textAlign as CanvasTextAlign;
  ctx.textBaseline = 'middle';

  const x = w / 2;
  const y = h / 2;

  const pulseScale = layer.pulse
    ? 1 + audioData.energy * (layer.pulseIntensity ?? 0.3) * 0.3 * (audioData.isBeat ? 1.5 : 1.0)
    : 1;
  if (pulseScale !== 1) {
    ctx.translate(x, y);
    ctx.scale(pulseScale, pulseScale);
    ctx.translate(-x, -y);
  }

  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  if (layer.textStrokeEnabled) {
    ctx.strokeStyle = toRgba(layer.textStrokeColor ?? '#000000', layer.textStrokeOpacity ?? 1);
    ctx.lineWidth = Math.max(1, (layer.textStrokeWidth ?? 3) * (h / 1080));
    ctx.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      ctx.strokeText(lines[i], x, startY + i * lineHeight);
    }
  }

  ctx.fillStyle = layer.textColor ?? '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, startY + i * lineHeight);
  }

  const textDecoration = layer.textDecoration ?? 'none';
  if (textDecoration !== 'none') {
    ctx.strokeStyle = layer.textColor ?? '#ffffff';
    ctx.lineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const lineY = startY + i * lineHeight;
      const tw = ctx.measureText(lines[i]).width;
      let lx = x;
      if (textAlign === 'center') lx = x - tw / 2;
      else if (textAlign === 'right') lx = x - tw;
      const decorY = textDecoration === 'underline' ? lineY + fontSize * 0.55 : lineY;
      ctx.beginPath();
      ctx.moveTo(lx, decorY);
      ctx.lineTo(lx + tw, decorY);
      ctx.stroke();
    }
  }
}

export function renderFrame(
  frameData: AudioData,
  width: number,
  height: number,
  fps: number,
  layers: Layer[],
  transform: Transform,
  backgroundColor: string,
  bgAlpha: number,
  ctx: SKRSContext2D,
  preloadedImages?: Map<string, Image>,
): void {
  const alpha = bgAlpha > 0 ? bgAlpha : trailAlpha(fps);
  const scale = width / 1920;
  const lw = 1920;
  const lh = Math.round(height / scale);

  ctx.save();
  ctx.scale(scale, scale);

  // 1. Trail / background fill
  ctx.fillStyle = toRgba(backgroundColor, alpha);
  ctx.fillRect(0, 0, lw, lh);

  const applyTransform = (t: Transform) => {
    const cx = lw / 2;
    const cy = lh / 2;
    const ox = (t.offsetX / 100) * (lw / 2);
    const oy = (t.offsetY / 100) * (lh / 2);
    ctx.translate(cx + ox, cy + oy);
    ctx.rotate((t.rotation * Math.PI) / 180);
    const sx = t.scale * t.scaleX * (t.mirrorX ? -1 : 1);
    const sy = t.scale * t.scaleY * (t.mirrorY ? -1 : 1);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -cy);
  };

  // 3. Draw each layer with its own opacity and blend mode
  for (const layer of layers) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    ctx.save();
    if (layer.transform) applyTransform(layer.transform);
    applyTransform(transform);

    if (layer.layerType === 'image') {
      const img = preloadedImages?.get(layer.id);
      if (img) {
        drawImageLayer(ctx, img, layer, frameData, lw, lh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(ctx, layer, lw, lh, frameData);
    } else {
      const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette as PaletteName);
      const effectInstance = effectInstances[layer.effect as EffectName] ?? effectInstances.spectrum;
      effectInstance.draw(ctx, frameData, lw, lh, colors);
    }
    ctx.restore();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Create a canvas + context pair for the render pipeline.
 */
export function createRenderCanvas(
  width: number,
  height: number,
): { canvas: Canvas; ctx: SKRSContext2D } {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}
