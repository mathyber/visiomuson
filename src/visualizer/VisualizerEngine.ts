import type { AudioData } from '../audio/types.js';
import { BaseEffect } from './BaseEffect.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import { getPalette } from './palettes.js';
import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './transform.js';
import { ensureFont } from './fontLoader.js';
import { NeonGridEffect } from './effects/NeonGridEffect.js';
import { HypnoVortex } from './effects/HypnoVortex.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular' | 'neongrid' | 'hypnovortex';

const EFFECTS: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
  neongrid: new NeonGridEffect(),
  hypnovortex: new HypnoVortex(),
};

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

function computeDrawRect(
  imgW: number, imgH: number,
  canvasW: number, canvasH: number,
  fit: Layer['fit'],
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

function drawText(
  c: CanvasRenderingContext2D,
  layer: Layer,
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
  fontParts.push(`${fontSize}px`, `"${fontFamily}"`);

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
  c.textAlign = textAlign as CanvasTextAlign;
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
    c.strokeStyle = layer.textColor ?? '#ffffff';
    c.lineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const lineY = startY + i * lineHeight;
      const tw = c.measureText(lines[i]).width;
      let lx = x;
      if (textAlign === 'center') lx = x - tw / 2;
      else if (textAlign === 'right') lx = x - tw;
      const decorY = textDecoration === 'underline' ? lineY + fontSize * 0.55 : lineY;
      c.beginPath();
      c.moveTo(lx, decorY);
      c.lineTo(lx + tw, decorY);
      c.stroke();
    }
  }

  if (pulseScale !== 1) c.restore();
}

export class VisualizerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private layers: Layer[] = [];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;
  private globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
  private backgroundColor = '#0a0a0f';
  private fixedSize: { width: number; height: number } | null = null;
  private imageCache = new Map<string, HTMLImageElement>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;
    // Detached canvas (no parent) = offscreen recording — use dpr=1, fixed dimensions
    this.dpr = canvas.parentElement ? (window.devicePixelRatio || 1) : 1;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.handleResize();
  }

  setLayers(layers: Layer[]): void {
    this.layers = layers;

    const activeIds = new Set(layers.map(l => l.id));
    for (const id of this.imageCache.keys()) {
      if (!activeIds.has(id)) this.imageCache.delete(id);
    }
    for (const layer of layers) {
      if (layer.layerType === 'image' && layer.imageDataUrl && !this.imageCache.has(layer.id)) {
        const img = new Image();
        img.src = layer.imageDataUrl;
        this.imageCache.set(layer.id, img);
      }
      if (layer.layerType === 'text' && layer.fontFamily) {
        ensureFont(layer.fontFamily).catch(() => {});
      }
    }
  }

  setTransform(t: Partial<EffectTransform>): void {
    this.globalTransform = { ...this.globalTransform, ...t };
  }

  setBackgroundColor(color: string): void {
    this.backgroundColor = color;
  }

  setAudioDataSource(getter: () => AudioData | null): void {
    this.getAudioData = getter;
  }

  setFixedSize(size: { width: number; height: number } | null): void {
    this.fixedSize = size;
    this.handleResize();
  }

  start(): void {
    if (this.rafId !== null) return;
    this.loop();
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  get logicalWidth(): number {
    return this.canvas.width / this.dpr;
  }

  get logicalHeight(): number {
    return this.canvas.height / this.dpr;
  }

  private applyEffectTransform(t: EffectTransform, w: number, h: number): void {
    const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale, scaleX, scaleY } = t;
    const ox = (offsetX / 100) * (w / 2);
    const oy = (offsetY / 100) * (h / 2);
    this.ctx.translate(w / 2 + ox, h / 2 + oy);
    this.ctx.rotate((rotation * Math.PI) / 180);
    const sx = scale * scaleX * (mirrorX ? -1 : 1);
    const sy = scale * scaleY * (mirrorY ? -1 : 1);
    this.ctx.scale(sx, sy);
    this.ctx.translate(-w / 2, -h / 2);
  }

  private loop(): void {
    this.rafId = requestAnimationFrame(() => this.loop());

    // Always render at 1920px logical width so transforms and bar counts match
    // the recording worker and server renderer exactly.
    const LW = 1920;
    const scale = this.canvas.width / LW;
    const lh = Math.round(this.canvas.height / scale);

    this.ctx.save();
    this.ctx.scale(scale, scale);

    // Background fill is not transformed — always covers the full canvas for trail effect
    // Alpha matches server formula: 1 - 0.15^(60/fps), assumes ~60fps RAF
    this.ctx.fillStyle = toRgba(this.backgroundColor, 0.85);
    this.ctx.fillRect(0, 0, LW, lh);

    const data = this.getAudioData?.();
    for (const layer of this.layers) {
      if (layer.visible === false) continue;
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      this.ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
      this.applyEffectTransform(layerTransform, LW, lh);
      this.applyEffectTransform(this.globalTransform, LW, lh);

      if (layer.layerType === 'image') {
        const img = this.imageCache.get(layer.id);
        if (img && img.complete && img.naturalWidth > 0) {
          const intensity = layer.pulseIntensity ?? 0.3;
          const pulseScale = (layer.pulse && data)
            ? 1 + data.energy * intensity * 0.3 * (data.isBeat ? 1.5 : 1.0)
            : 1;
          const { dx, dy, dw, dh } = computeDrawRect(img.naturalWidth, img.naturalHeight, LW, lh, layer.fit);
          if (pulseScale !== 1) {
            this.ctx.translate(LW / 2, lh / 2);
            this.ctx.scale(pulseScale, pulseScale);
            this.ctx.translate(-LW / 2, -lh / 2);
          }
          this.ctx.drawImage(img, dx, dy, dw, dh);
        }
      } else if (layer.layerType === 'text' || layer.text !== undefined) {
        drawText(this.ctx, layer, LW, lh, data ?? null);
      } else if (data) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        EFFECTS[layer.effect as EffectName]?.draw(this.ctx, data, LW, lh, palette);
      }

      this.ctx.restore();
    }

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
      return;
    }

    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
  }

  destroy(): void {
    this.stop();
    this.resizeObserver.disconnect();
    this.imageCache.clear();
  }
}
