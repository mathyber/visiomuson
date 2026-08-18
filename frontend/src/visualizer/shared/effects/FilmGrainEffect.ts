import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

const MAX_NOISE_DIM = 960;
// How strongly the grain channels follow the palette color vs. staying neutral gray —
// 1 would fully crush a channel whenever the palette color is dark in it, 0 is plain B/W grain.
const TINT_AMOUNT = 0.6;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Per-channel multiplier so mid-gray (128) reproduces the palette color exactly, scaled down by TINT_AMOUNT. */
function paletteTint(palette: string[]): [number, number, number] {
  const [r, g, b] = parseHex(palette[0] ?? '#808080');
  return [r, g, b].map((c) => 1 + (c / 128 - 1) * TINT_AMOUNT) as [number, number, number];
}

export class FilmGrainEffect extends BaseEffect {
  readonly name = 'Film Grain';

  private noiseCanvas: CanvasLike | null = null;
  private noiseW = 0;
  private noiseH = 0;
  private pulse = 0;
  private prevActive = false;

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      intensity: clamp01(numParam(params, 'intensity', 0.35)),
      grainSize: clamp(numParam(params, 'grainSize', 2), 1, 6),
      contrast: clamp01(numParam(params, 'contrast', 0.6)),
      audioReactive: typeof params.audioReactive === 'boolean' ? params.audioReactive : true,
    };
  }

  private step(dt: number, data: AudioData, sources: number[]): void {
    this.pulse *= Math.exp(-5 * dt);
    const { active } = resolveCrossings(data, sources);
    if (active && !this.prevActive) this.pulse = Math.min(1, this.pulse + 0.7);
    this.prevActive = active;
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params ?? {});
    this.step(dt, data, p.sources);
  }

  override getState(): EffectState {
    return { pulse: this.pulse, prevActive: this.prevActive };
  }

  override setState(state: EffectState): void {
    if (typeof state.pulse === 'number') this.pulse = clamp01(state.pulse);
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
  }

  private renderNoise(nw: number, nh: number, contrast: number, tint: [number, number, number]): CanvasLike {
    if (!this.noiseCanvas || this.noiseW !== nw || this.noiseH !== nh) {
      this.noiseCanvas = createOffscreenCanvas(nw, nh);
      this.noiseW = nw;
      this.noiseH = nh;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nctx = this.noiseCanvas.getContext('2d') as any;
    const imageData = nctx.createImageData(nw, nh);
    const data = imageData.data;
    const spread = 255 * contrast;
    const [tr, tg, tb] = tint;
    for (let i = 0; i < data.length; i += 4) {
      // Average of two randoms approximates a filmic bell-shaped grain distribution —
      // plain uniform noise reads as harsh, blocky TV static rather than organic grain.
      const soft = (Math.random() + Math.random()) * 0.5;
      const gray = clamp(128 + (soft - 0.5) * spread, 0, 255);
      data[i] = clamp(gray * tr, 0, 255);
      data[i + 1] = clamp(gray * tg, 0, 255);
      data[i + 2] = clamp(gray * tb, 0, 255);
      data[i + 3] = 255;
    }
    nctx.putImageData(imageData, 0, 0);
    return this.noiseCanvas;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, p.sources);

    let intensity = p.intensity;
    if (p.audioReactive) {
      intensity *= clamp(0.65 + data.energySmoothed * 0.9, 0.5, 1.6);
      intensity = clamp01(intensity + this.pulse * 0.35);
    }
    if (intensity < 0.005) return;

    const refScale = Math.min(width, height) / 1080;
    const grainPx = Math.max(1, p.grainSize * refScale);
    const nw = clamp(Math.round(width / grainPx), 1, MAX_NOISE_DIM);
    const nh = clamp(Math.round(height / grainPx), 1, MAX_NOISE_DIM);
    const noise = this.renderNoise(nw, nh, p.contrast, paletteTint(palette));

    ctx.save();
    (ctx as any).imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = intensity;
    ctx.drawImage(noise as any, 0, 0, width, height);
    ctx.restore();
  }
}

export const filmGrainEffectDefinition = {
  ctor: FilmGrainEffect,
  icon: '▓',
  label: { en: 'Film Grain', ru: 'Киношум / Зерно' },
  category: 'overlay',
  fullscreen: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  stateful: true,
  defaultPalette: 'mono',
  params: {
    intensity: {
      type: 'number',
      label: { en: 'Intensity', ru: 'Интенсивность' },
      default: 0.68,
      min: 0,
      max: 1,
      step: 0.01,
    },
    grainSize: {
      type: 'number',
      label: { en: 'Grain size', ru: 'Размер зерна' },
      default: 4,
      min: 1,
      max: 6,
      step: 0.5,
    },
    contrast: {
      type: 'number',
      label: { en: 'Contrast', ru: 'Контраст' },
      default: 0.75,
      min: 0,
      max: 1,
      step: 0.05,
    },
    audioReactive: {
      type: 'boolean',
      label: { en: 'Audio reactive', ru: 'Реакция на звук' },
      default: true,
    },
  },
} satisfies EffectDefinition;
