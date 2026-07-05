import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

type Chunk = {
  x0: number; // fraction 0..1
  x1: number; // fraction 0..1
  extraShiftFrac: number;
};

type Bar = {
  yFrac: number;
  hFrac: number;
  shiftFrac: number;
  ageSec: number;
  lifeSec: number;
  colorSeed: number;
  chunks: Chunk[];
};

const BAR_LIFE_MIN = 0.05;
const BAR_LIFE_MAX = 0.2;
const BAND_H_MIN = 0.006;
const BAND_H_MAX = 0.035;
// Noise cells sized off the current aspect ratio (target ~160 cells along the longer
// edge) so grain stays square instead of stretching into rectangles in portrait frames.
const NOISE_CELL_TARGET = 160;

function noiseDims(width: number, height: number): { w: number; h: number } {
  const aspect = width / Math.max(1, height);
  return aspect >= 1
    ? { w: NOISE_CELL_TARGET, h: Math.max(1, Math.round(NOISE_CELL_TARGET / aspect)) }
    : { w: Math.max(1, Math.round(NOISE_CELL_TARGET * aspect)), h: NOISE_CELL_TARGET };
}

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

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

function spawnBar(rng: () => number): Bar {
  const chunkCount = 2 + Math.floor(rng() * 3); // 2..4
  const cuts = [0, ...Array.from({ length: chunkCount - 1 }, () => rng()), 1].sort((a, b) => a - b);
  const chunks: Chunk[] = [];
  for (let i = 0; i < chunkCount; i++) {
    chunks.push({ x0: cuts[i], x1: cuts[i + 1], extraShiftFrac: (rng() - 0.5) * 0.05 });
  }
  return {
    yFrac: rng(),
    hFrac: BAND_H_MIN + rng() * (BAND_H_MAX - BAND_H_MIN),
    shiftFrac: (rng() - 0.5) * 0.08,
    ageSec: 0,
    lifeSec: BAR_LIFE_MIN + rng() * (BAR_LIFE_MAX - BAR_LIFE_MIN),
    colorSeed: Math.floor(rng() * 1000),
    chunks,
  };
}

export class GlitchEffect extends BaseEffect {
  readonly name = 'Glitch';

  private bars: Bar[] = [];
  private spawnTimer = 0;
  private prevActive = false;
  private shockAmt = 0;
  private noiseCanvas: CanvasLike | null = null;
  private noiseW = 0;
  private noiseH = 0;

  private rng(): number {
    return Math.random();
  }

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      barCount: clamp(Math.round(numParam(params, 'barCount', 6)), 1, 20),
      rgbSplit: clamp(numParam(params, 'rgbSplit', 6), 0, 30),
      scanlineOpacity: clamp(numParam(params, 'scanlineOpacity', 0.22), 0, 0.8),
      scanlineSpacing: clamp(numParam(params, 'scanlineSpacing', 4), 2, 16),
      noiseAmount: clamp(numParam(params, 'noiseAmount', 0.3), 0, 1),
      glitchOnHits: typeof params.glitchOnHits === 'boolean' ? params.glitchOnHits : true,
    };
  }

  private step(dt: number, data: AudioData, p: ReturnType<GlitchEffect['resolveParams']>): void {
    this.shockAmt *= Math.exp(-6 * dt);

    const { active, level } = resolveCrossings(data, p.sources);
    if (p.glitchOnHits && active && !this.prevActive) {
      const burst = Math.max(2, Math.round(p.barCount * 0.7));
      for (let i = 0; i < burst; i++) this.bars.push(spawnBar(this.rng.bind(this)));
      this.shockAmt = Math.min(1, this.shockAmt + 0.6 + clamp01(level) * 0.5);
    }
    this.prevActive = active;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.bars.length < p.barCount * 2) {
      this.bars.push(spawnBar(this.rng.bind(this)));
      const avgLife = (BAR_LIFE_MIN + BAR_LIFE_MAX) / 2;
      this.spawnTimer = (avgLife / Math.max(1, p.barCount)) * (0.6 + this.rng() * 0.8);
    }

    for (let i = this.bars.length - 1; i >= 0; i--) {
      this.bars[i].ageSec += dt;
      if (this.bars[i].ageSec >= this.bars[i].lifeSec) this.bars.splice(i, 1);
    }
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      bars: this.bars.map((b) => ({ ...b, chunks: b.chunks.map((c) => ({ ...c })) })),
      spawnTimer: this.spawnTimer,
      prevActive: this.prevActive,
      shockAmt: this.shockAmt,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.bars;
    if (Array.isArray(raw)) {
      this.bars = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        const lifeSec = typeof o.lifeSec === 'number' ? clamp(o.lifeSec, 0.01, 1) : BAR_LIFE_MIN;
        const ageSec = typeof o.ageSec === 'number' ? o.ageSec : 0;
        if (ageSec >= lifeSec) return [];
        const rawChunks = o.chunks;
        const chunks = Array.isArray(rawChunks)
          ? rawChunks.flatMap((c) => {
              if (!c || typeof c !== 'object') return [];
              const co = c as Record<string, unknown>;
              return [{
                x0: typeof co.x0 === 'number' ? clamp01(co.x0) : 0,
                x1: typeof co.x1 === 'number' ? clamp01(co.x1) : 1,
                extraShiftFrac: typeof co.extraShiftFrac === 'number' ? co.extraShiftFrac : 0,
              }];
            })
          : [];
        return [{
          yFrac: typeof o.yFrac === 'number' ? clamp01(o.yFrac) : 0,
          hFrac: typeof o.hFrac === 'number' ? clamp(o.hFrac, 0.001, 0.2) : BAND_H_MIN,
          shiftFrac: typeof o.shiftFrac === 'number' ? o.shiftFrac : 0,
          ageSec,
          lifeSec,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
          chunks: chunks.length > 0 ? chunks : [{ x0: 0, x1: 1, extraShiftFrac: 0 }],
        }];
      });
    }
    if (typeof state.spawnTimer === 'number') this.spawnTimer = state.spawnTimer;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.shockAmt === 'number') this.shockAmt = clamp01(state.shockAmt);
  }

  private drawNoise(ctx: Ctx2D, width: number, height: number, amount: number): void {
    const { w: nw, h: nh } = noiseDims(width, height);
    if (!this.noiseCanvas || this.noiseW !== nw || this.noiseH !== nh) {
      this.noiseCanvas = createOffscreenCanvas(nw, nh);
      this.noiseW = nw;
      this.noiseH = nh;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nctx = this.noiseCanvas.getContext('2d') as any;
    const imageData = nctx.createImageData(nw, nh);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = Math.random() < amount ? Math.round(255 * (0.3 + Math.random() * 0.7)) : 0;
    }
    nctx.putImageData(imageData, 0, 0);

    (ctx as any).imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.noiseCanvas as any, 0, 0, width, height);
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
    this.step(dt, data, p);

    ctx.save();

    if (this.bars.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      const fallback = '#8fd6ff';
      const rgbSplitPx = (p.rgbSplit + this.shockAmt * p.rgbSplit * 1.5) * (width / 1920);

      for (const bar of this.bars) {
        const t = clamp01(bar.ageSec / bar.lifeSec);
        const env = Math.pow(1 - t, 0.6);
        if (env < 0.02) continue;

        const y0 = bar.yFrac * height;
        const bandH = Math.max(1, bar.hFrac * Math.min(width, height));
        const color = getPaletteColor(palette, bar.colorSeed, fallback);
        const coreAlpha = 0.5 * env;
        const fringeAlpha = 0.4 * env;

        for (const chunk of bar.chunks) {
          const x0 = chunk.x0 * width;
          const cw = Math.max(0, (chunk.x1 - chunk.x0) * width);
          if (cw < 1) continue;
          const shiftPx = (bar.shiftFrac + chunk.extraShiftFrac) * width;

          ctx.fillStyle = toRgba(color, coreAlpha);
          ctx.fillRect(x0 + shiftPx, y0, cw, bandH);
          ctx.fillStyle = toRgba('#ff2b4d', fringeAlpha);
          ctx.fillRect(x0 + shiftPx - rgbSplitPx, y0, cw, bandH);
          ctx.fillStyle = toRgba('#00e5ff', fringeAlpha);
          ctx.fillRect(x0 + shiftPx + rgbSplitPx, y0, cw, bandH);
        }
      }
    }

    if (p.scanlineOpacity > 0.005) {
      ctx.globalCompositeOperation = 'source-over';
      const spacingPx = Math.max(2, p.scanlineSpacing * (Math.min(width, height) / 1080));
      ctx.strokeStyle = toRgba('#000000', p.scanlineOpacity);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = 0; y < height; y += spacingPx) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }

    if (p.noiseAmount > 0.01) {
      this.drawNoise(ctx, width, height, p.noiseAmount);
    }

    ctx.restore();
  }
}

export const glitchEffectDefinition = {
  ctor: GlitchEffect,
  icon: '▒',
  label: { en: 'Glitch / VHS', ru: 'Глитч / VHS' },
  category: 'overlay',
  fullscreen: true,
  audioBias: { bassBoost: 1.0, trebleBoost: 1.3, speed: 1.1 },
  stateful: true,
  params: {
    barCount: {
      type: 'number',
      label: { en: 'Glitch bars', ru: 'Глитч-полосы' },
      default: 6,
      min: 1,
      max: 20,
      step: 1,
    },
    rgbSplit: {
      type: 'number',
      label: { en: 'RGB split', ru: 'Разбег каналов' },
      default: 6,
      min: 0,
      max: 30,
      step: 1,
    },
    scanlineOpacity: {
      type: 'number',
      label: { en: 'Scanlines', ru: 'Строчная развёртка' },
      default: 0.22,
      min: 0,
      max: 0.8,
      step: 0.02,
    },
    scanlineSpacing: {
      type: 'number',
      label: { en: 'Scanline spacing', ru: 'Шаг строк' },
      default: 4,
      min: 2,
      max: 16,
      step: 1,
    },
    noiseAmount: {
      type: 'number',
      label: { en: 'Static noise', ru: 'Шум/статика' },
      default: 0.3,
      min: 0,
      max: 1,
      step: 0.05,
    },
    glitchOnHits: {
      type: 'boolean',
      label: { en: 'Burst on hits', ru: 'Всплеск на ударах' },
      default: true,
    },
  },
} satisfies EffectDefinition;
