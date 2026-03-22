import type { AudioData } from '../audio/types.js';
import { BaseEffect } from './BaseEffect.js';
import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import type { PaletteName } from './palettes.js';
import { getPalette } from './palettes.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular';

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
  private currentEffect: EffectName = 'spectrum';
  private currentPalette: string[];
  private getAudioData: (() => AudioData | null) | null = null;
  private dpr: number;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;
    this.dpr = window.devicePixelRatio || 1;
    this.currentPalette = getPalette('neon');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.handleResize();
  }

  setEffect(effect: EffectName): void {
    this.currentEffect = effect;
  }

  setPalette(name: PaletteName): void {
    this.currentPalette = getPalette(name);
  }

  setAudioDataSource(getter: () => AudioData | null): void {
    this.getAudioData = getter;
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

  private loop(): void {
    this.rafId = requestAnimationFrame(() => this.loop());

    const w = this.logicalWidth;
    const h = this.logicalHeight;

    this.ctx.save();
    this.ctx.scale(this.dpr, this.dpr);

    // Clear with semi-transparent background for trail effect
    this.ctx.fillStyle = 'rgba(10, 10, 15, 0.85)';
    this.ctx.fillRect(0, 0, w, h);

    const data = this.getAudioData?.();
    if (data) {
      const effect = EFFECTS[this.currentEffect];
      effect.draw(this.ctx, data, w, h, this.currentPalette);
    }

    this.ctx.restore();
  }

  private handleResize(): void {
    this.dpr = window.devicePixelRatio || 1;
    const parent = this.canvas.parentElement;
    if (!parent) return;

    const { width, height } = parent.getBoundingClientRect();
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
