import type { AudioData } from '../audio/types.js';
import { BaseEffect } from './BaseEffect.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import { getPalette } from './palettes.js';
import type { Layer } from '../api/client.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular';

export interface EffectTransform {
  rotation: number;  // degrees
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;   // -100..100 (% of half-width)
  offsetY: number;   // -100..100 (% of half-height)
  scale: number;     // 0.25..4
}

export const DEFAULT_TRANSFORM: EffectTransform = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
};

const EFFECTS: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
};

export class VisualizerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private layers: Layer[] = [];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;
  private transform: EffectTransform = { ...DEFAULT_TRANSFORM };
  private fixedSize: { width: number; height: number } | null = null;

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
  }

  setTransform(t: Partial<EffectTransform>): void {
    this.transform = { ...this.transform, ...t };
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

  private applyEffectTransform(w: number, h: number): void {
    const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale } = this.transform;
    const ox = (offsetX / 100) * (w / 2);
    const oy = (offsetY / 100) * (h / 2);
    this.ctx.translate(w / 2 + ox, h / 2 + oy);
    this.ctx.rotate((rotation * Math.PI) / 180);
    this.ctx.scale(mirrorX ? -scale : scale, mirrorY ? -scale : scale);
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
    this.ctx.fillStyle = 'rgba(10, 10, 15, 0.85)';
    this.ctx.fillRect(0, 0, w, h);

    const data = this.getAudioData?.();
    if (data) {
      for (const layer of this.layers) {
        this.ctx.save();
        this.ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        this.ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
        this.applyEffectTransform(w, h);
        EFFECTS[layer.effect as EffectName]?.draw(this.ctx, data, w, h, getPalette(layer.palette));
        this.ctx.restore();
      }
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
  }
}
