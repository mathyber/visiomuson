import type { AudioData } from '../audio/types.js';
import { BaseEffect } from './BaseEffect.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import { getPalette } from './palettes.js';
import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './transform.js';
import { ensureFont } from './fontLoader.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular';

const EFFECTS: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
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

interface TextBitmapEntry {
  key: string;
  canvas: OffscreenCanvas;
  bmpW: number;
  bmpH: number;
  anchorFractionX: number; // 0=left, 0.5=center, 1=right
}

function makeTextKey(layer: Layer, h: number): string {
  return `${layer.text}|${layer.fontFamily ?? ''}|${layer.fontSize ?? ''}|${layer.fontWeight ?? ''}|${layer.textColor ?? ''}|${layer.textAlign ?? ''}|${h}`;
}

function buildTextBitmap(layer: Layer, h: number): TextBitmapEntry {
  const text = layer.text ?? '';
  const fontSize = Math.round((layer.fontSize ?? 64) * (h / 1080));
  const fontWeight = layer.fontWeight ?? 'normal';
  const fontFamily = layer.fontFamily ?? 'Arial';
  const textAlign = layer.textAlign ?? 'center';
  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const strokeWidth = Math.max(1, fontSize * 0.06);
  const pad = strokeWidth + 2;

  const probe = new OffscreenCanvas(1, 1);
  const pCtx = probe.getContext('2d')!;
  pCtx.font = `${fontWeight} ${fontSize}px "${fontFamily}"`;
  const maxWidth = Math.max(...lines.map(l => pCtx.measureText(l).width));

  const bmpW = Math.ceil(maxWidth) + pad * 2;
  const bmpH = Math.ceil(lines.length * lineHeight) + pad * 2;

  const bmp = new OffscreenCanvas(bmpW, bmpH);
  const ctx = bmp.getContext('2d')!;
  ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}"`;
  ctx.textBaseline = 'middle';

  let anchorFractionX: number;
  let textX: number;
  if (textAlign === 'left') {
    anchorFractionX = 0; textX = pad; ctx.textAlign = 'left';
  } else if (textAlign === 'right') {
    anchorFractionX = 1; textX = bmpW - pad; ctx.textAlign = 'right';
  } else {
    anchorFractionX = 0.5; textX = bmpW / 2; ctx.textAlign = 'center';
  }

  const startY = pad + lineHeight / 2;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = strokeWidth;
  ctx.lineJoin = 'round';
  for (let i = 0; i < lines.length; i++) {
    ctx.strokeText(lines[i], textX, startY + i * lineHeight);
  }
  ctx.fillStyle = layer.textColor ?? '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], textX, startY + i * lineHeight);
  }

  const key = makeTextKey(layer, h);
  return { key, canvas: bmp, bmpW, bmpH, anchorFractionX };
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
  private textBitmapCache = new Map<string, TextBitmapEntry>();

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
    // Clean up cached images and text bitmaps for removed layers
    for (const id of this.imageCache.keys()) {
      if (!activeIds.has(id)) this.imageCache.delete(id);
    }
    for (const id of this.textBitmapCache.keys()) {
      if (!activeIds.has(id)) this.textBitmapCache.delete(id);
    }
    for (const layer of layers) {
      // Preload images
      if (layer.layerType === 'image' && layer.imageDataUrl && !this.imageCache.has(layer.id)) {
        const img = new Image();
        img.src = layer.imageDataUrl;
        this.imageCache.set(layer.id, img);
      }
      // Preload fonts (fire and forget — canvas uses fallback until ready)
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

    const w = this.logicalWidth;
    const h = this.logicalHeight;

    this.ctx.save();
    this.ctx.scale(this.dpr, this.dpr);

    // Background fill is not transformed — always covers the full canvas for trail effect
    // Alpha matches server formula: 1 - 0.15^(60/fps), assumes ~60fps RAF
    this.ctx.fillStyle = toRgba(this.backgroundColor, 0.85);
    this.ctx.fillRect(0, 0, w, h);

    const data = this.getAudioData?.();
    for (const layer of this.layers) {
      if (layer.visible === false) continue;
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      this.ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
      this.applyEffectTransform(layerTransform, w, h);
      this.applyEffectTransform(this.globalTransform, w, h);

      if (layer.layerType === 'image') {
        const img = this.imageCache.get(layer.id);
        if (img && img.complete && img.naturalWidth > 0) {
          const intensity = layer.pulseIntensity ?? 0.3;
          const pulseScale = (layer.pulse && data)
            ? 1 + data.energy * intensity * 0.3 * (data.isBeat ? 1.5 : 1.0)
            : 1;
          const { dx, dy, dw, dh } = computeDrawRect(img.naturalWidth, img.naturalHeight, w, h, layer.fit);
          if (pulseScale !== 1) {
            this.ctx.translate(w / 2, h / 2);
            this.ctx.scale(pulseScale, pulseScale);
            this.ctx.translate(-w / 2, -h / 2);
          }
          this.ctx.drawImage(img, dx, dy, dw, dh);
        }
      } else if (layer.layerType === 'text' || layer.text !== undefined) {
        const cacheKey = makeTextKey(layer, h);
        let entry = this.textBitmapCache.get(layer.id);
        if (!entry || entry.key !== cacheKey) {
          entry = buildTextBitmap(layer, h);
          this.textBitmapCache.set(layer.id, entry);
        }
        const { canvas: bmpCanvas, bmpW, bmpH, anchorFractionX } = entry;
        const x = ((layer.textPositionX ?? 50) / 100) * w;
        const y = ((layer.textPositionY ?? 50) / 100) * h;
        const pulseScale = (layer.pulse && data)
          ? 1 + data.energy * (layer.pulseIntensity ?? 0.3) * 0.3 * (data.isBeat ? 1.5 : 1.0)
          : 1;
        if (pulseScale !== 1) {
          this.ctx.translate(x, y);
          this.ctx.scale(pulseScale, pulseScale);
          this.ctx.translate(-x, -y);
        }
        this.ctx.drawImage(bmpCanvas, x - bmpW * anchorFractionX, y - bmpH / 2);
      } else if (data) {
        const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette ?? 'neon');
        EFFECTS[layer.effect as EffectName]?.draw(this.ctx, data, w, h, palette);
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
    this.textBitmapCache.clear();
  }
}
