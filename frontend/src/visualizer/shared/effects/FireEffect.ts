import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Realistic fire effect: CA provides organic flickering texture,
 * an oval mask provides clean flame shape (no more flat bottoms or weird tails).
 */
export class FireEffect extends BaseEffect {
  readonly name = 'Fire';

  private offscreen: CanvasLike | null = null;
  private fw = 0;
  private fh = 0;
  private cells: Uint8Array | null = null;
  private imgData: { data: Uint8ClampedArray } | null = null;
  private pal = new Uint8Array(256 * 4);
  private lastPaletteKey = '';
  private windPhase = 0;
  // Pending state applied on next init() (from setState before first draw)
  private _pendingCells: Uint8Array | null = null;
  private _pendingWindPhase: number | null = null;

  private buildPalette(palette: string[]): void {
    const colors = palette.slice(0, 6).map(parseHex);
    if (colors.length === 0) colors.push([255, 80, 0]);

    type Stop = { t: number; r: number; g: number; b: number; a: number };
    const stops: Stop[] = [
      { t: 0,    r: 0, g: 0, b: 0, a: 0 },
      { t: 0.10, r: Math.round(colors[0][0] * 0.25), g: Math.round(colors[0][1] * 0.25), b: Math.round(colors[0][2] * 0.25), a: 90 },
    ];
    const step = colors.length > 1 ? 0.70 / (colors.length - 1) : 0.70;
    colors.forEach(([r, g, b], i) => stops.push({ t: 0.15 + step * i, r, g, b, a: 255 }));
    stops.push({ t: 1, r: 255, g: 255, b: 255, a: 255 });

    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      let s0 = stops[0], s1 = stops[1];
      for (let s = 0; s < stops.length - 1; s++) {
        if (t >= stops[s].t) { s0 = stops[s]; s1 = stops[s + 1]; }
      }
      const span = s1.t - s0.t;
      const loc = span > 0 ? Math.min(1, (t - s0.t) / span) : 0;
      const b = i * 4;
      this.pal[b]     = Math.round(lerp(s0.r, s1.r, loc));
      this.pal[b + 1] = Math.round(lerp(s0.g, s1.g, loc));
      this.pal[b + 2] = Math.round(lerp(s0.b, s1.b, loc));
      this.pal[b + 3] = Math.round(lerp(s0.a, s1.a, loc));
    }
    this.lastPaletteKey = palette.join(',');
  }

  private init(width: number, height: number, palette: string[]): void {
    this.fw = Math.max(80, Math.floor(width / 4));
    this.fh = Math.max(45, Math.floor(height / 4));
    this.offscreen = createOffscreenCanvas(this.fw, this.fh);
    // Apply pending cells state if it matches the grid size, otherwise start fresh
    if (this._pendingCells && this._pendingCells.length === this.fw * this.fh) {
      this.cells = new Uint8Array(this._pendingCells);
    } else {
      this.cells = new Uint8Array(this.fw * this.fh);
    }
    this._pendingCells = null;
    if (this._pendingWindPhase !== null) {
      this.windPhase = this._pendingWindPhase;
      this._pendingWindPhase = null;
    }
    const offCtx = this.offscreen.getContext('2d') as any;
    this.imgData = offCtx.createImageData(this.fw, this.fh);
    this.buildPalette(palette);
  }

  private step(bass: number, energy: number, crossingActive: boolean, waveform: Float32Array): void {
    const W = this.fw;
    const H = this.fh;
    const c = this.cells!;
    const srcRow = H - 4;

    // Clear below source
    for (let i = srcRow * W; i < W * H; i++) c[i] = 0;

    // Source: Gaussian centered horizontally
    const cx = W * 0.5;
    const sigma = W * (0.07 + bass * 0.11);
    const s2 = sigma * sigma * 2;
    const baseHeat = Math.min(255, 170 + bass * 80 + (crossingActive ? 55 : 0));
    const waveLen = waveform.length || 512;

    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const wi = Math.floor((x / W) * waveLen) % waveLen;
      const wv = (waveform[wi] ?? 0) * 18;
      const heat = Math.exp(-(dx * dx) / s2) * (baseHeat + wv + Math.random() * 20 - 10);
      c[srcRow * W + x] = heat < 0 ? 0 : heat > 255 ? 255 : heat | 0;
    }

    // CA: spread heat upward
    this.windPhase += 0.018;
    const wind = Math.sin(this.windPhase) * 0.22;
    const cooling = 1.4 + (1 - energy) * 3.5;

    for (let y = 0; y < srcRow; y++) {
      for (let x = 0; x < W; x++) {
        const xs = x + wind;
        const xL = xs - 1 < 0 ? 0 : xs - 1 >= W ? W - 1 : (xs - 1) | 0;
        const xC = xs     < 0 ? 0 : xs     >= W ? W - 1 :  xs      | 0;
        const xR = xs + 1 < 0 ? 0 : xs + 1 >= W ? W - 1 : (xs + 1) | 0;
        const row1 = (y + 1) * W;
        const row2 = y + 2 < srcRow ? (y + 2) * W : row1;
        const avg = (c[row1 + xC] + c[row1 + xL] + c[row1 + xR] + c[row2 + xC]) >> 2;
        const cooled = avg - Math.random() * cooling;
        c[y * W + x] = cooled < 1 ? 0 : cooled > 255 ? 255 : cooled;
      }
    }
  }

  /** Advance fire simulation state without drawing for local export preroll. */
  tick(data: AudioData, width: number, height: number, _palette: string[]): void {
    if (!this.cells) {
      // Initialize cells only (no offscreen canvas needed for state simulation)
      this.fw = Math.max(80, Math.floor(width / 4));
      this.fh = Math.max(45, Math.floor(height / 4));
      if (this._pendingCells && this._pendingCells.length === this.fw * this.fh) {
        this.cells = new Uint8Array(this._pendingCells);
        this._pendingCells = null;
      } else {
        this.cells = new Uint8Array(this.fw * this.fh);
      }
      if (this._pendingWindPhase !== null) {
        this.windPhase = this._pendingWindPhase;
        this._pendingWindPhase = null;
      }
    }
    this.step(data.bass, data.energy, data.crossings[0]?.active ?? false, data.waveform);
  }

  getState(): EffectState {
    return {
      cells: this.cells ? Array.from(this.cells) : null,
      windPhase: this.windPhase,
      fw: this.fw,
      fh: this.fh,
    };
  }

  setState(state: EffectState): void {
    const cells = state.cells as number[] | null;
    this._pendingCells = cells ? new Uint8Array(cells) : null;
    this._pendingWindPhase = typeof state.windPhase === 'number' ? state.windPhase : null;
    this.windPhase = typeof state.windPhase === 'number' ? state.windPhase : this.windPhase;
    // If cells are already initialized (during warmup re-apply), update directly
    if (this.cells && cells && cells.length === this.cells.length) {
      this.cells.set(cells);
      this._pendingCells = null;
    }
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    // init() sizes the CA simulation grid off the REAL device buffer (not the logical 1080p-
    // equivalent width/height draw() otherwise receives) so grid detail keeps scaling up on
    // higher real export resolutions — __resScale (injected by the engines' generator dispatch)
    // recovers the real dimensions; falls back to 1 (treat width/height as real) for any caller
    // that doesn't go through that dispatch.
    if (!this.offscreen) {
      const resScaleForGrid = typeof params.__resScale === 'number' ? params.__resScale : 1;
      this.init(width * resScaleForGrid, height * resScaleForGrid, palette);
    }
    if (palette.join(',') !== this.lastPaletteKey) this.buildPalette(palette);

    this.step(data.bass, data.energy, data.crossings[0]?.active ?? false, data.waveform);

    const W = this.fw;
    const H = this.fh;
    const buf = this.imgData!.data;
    const pal = this.pal;
    const c = this.cells!;

    // Oval mask — center slightly below middle, reacts to audio
    const cx = W * 0.5;
    const cy = H * 0.54;
    const rx = W * (0.30 + data.bass * 0.12);
    const ry = H * (0.44 + data.energy * 0.05);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) * 4;

        // Oval distance
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d2 = nx * nx + ny * ny;

        if (d2 >= 1.0) {
          buf[idx] = buf[idx + 1] = buf[idx + 2] = buf[idx + 3] = 0;
          continue;
        }

        const heat = c[y * W + x];
        if (heat === 0) {
          buf[idx] = buf[idx + 1] = buf[idx + 2] = buf[idx + 3] = 0;
          continue;
        }

        // Smooth oval edge: fade over the outer 25% of the oval
        const inner = (1 - d2) / 0.25;
        const ovalAlpha = inner >= 1 ? 1 : inner * inner * (3 - 2 * inner);

        const p = heat * 4;
        buf[idx]     = pal[p];
        buf[idx + 1] = pal[p + 1];
        buf[idx + 2] = pal[p + 2];
        buf[idx + 3] = (pal[p + 3] * ovalAlpha) | 0;
      }
    }

    const offCtx = this.offscreen!.getContext('2d') as any;
    offCtx.putImageData(this.imgData!, 0, 0);

    (ctx as any).imageSmoothingEnabled = true;
    (ctx as any).imageSmoothingQuality = 'high';
    ctx.drawImage(this.offscreen as any, 0, 0, width, height);
  }
}

export const fireEffectDefinition = {
  ctor: FireEffect,
  icon: '🔥',
  label: { en: 'Fire', ru: 'Огонь' },
  category: 'particles',
  audioBias: { bassBoost: 1.4, trebleBoost: 0.3, speed: 1.0 },
  stateful: true,
  defaultPalette: 'fire',
} satisfies EffectDefinition;
