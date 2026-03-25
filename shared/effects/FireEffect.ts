import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Campfire-style fire effect using the Doom cellular automaton algorithm.
 * Heat source is a Gaussian bell curve at the bottom center — looks like a bonfire,
 * not a wall of fire. Reacts to audio: bass = flame height, beats = eruptions.
 * Color palette is derived from the user's chosen palette.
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

  // Slow oscillating wind phase (incremented each frame, avoids Date.now() in server render)
  private windPhase = 0;

  private buildPalette(palette: string[]): void {
    // Gradient stops: black (transparent) → dim first color → all palette colors → white-hot core
    const colors = palette.slice(0, 6).map(parseHex);
    if (colors.length === 0) colors.push([255, 80, 0]);

    type Stop = { t: number; r: number; g: number; b: number; a: number };

    const stops: Stop[] = [
      // Cold = transparent black
      { t: 0, r: 0, g: 0, b: 0, a: 0 },
      // First embers: very dark version of palette[0]
      {
        t: 0.1,
        r: Math.round(colors[0][0] * 0.25),
        g: Math.round(colors[0][1] * 0.25),
        b: Math.round(colors[0][2] * 0.25),
        a: 100,
      },
    ];

    // Spread palette colors evenly across heat range 0.15 → 0.85
    const colRange = 0.7;
    const step = colors.length > 1 ? colRange / (colors.length - 1) : colRange;
    colors.forEach(([r, g, b], i) => {
      stops.push({ t: 0.15 + step * i, r, g, b, a: 255 });
    });

    // White-hot at the very peak
    stops.push({ t: 1, r: 255, g: 255, b: 255, a: 255 });

    for (let i = 0; i < 256; i++) {
      const t = i / 255;

      // Find enclosing stops
      let s0 = stops[0];
      let s1 = stops[1];
      for (let s = 0; s < stops.length - 1; s++) {
        if (t >= stops[s].t) {
          s0 = stops[s];
          s1 = stops[s + 1];
        }
      }

      const span = s1.t - s0.t;
      const local = span > 0 ? Math.min(1, (t - s0.t) / span) : 0;

      const base = i * 4;
      this.pal[base]     = Math.round(lerp(s0.r, s1.r, local));
      this.pal[base + 1] = Math.round(lerp(s0.g, s1.g, local));
      this.pal[base + 2] = Math.round(lerp(s0.b, s1.b, local));
      this.pal[base + 3] = Math.round(lerp(s0.a, s1.a, local));
    }

    this.lastPaletteKey = palette.join(',');
  }

  private init(width: number, height: number, palette: string[]): void {
    this.fw = Math.max(80, Math.floor(width / 4));
    this.fh = Math.max(45, Math.floor(height / 4));

    this.offscreen = createOffscreenCanvas(this.fw, this.fh);
    this.cells = new Uint8Array(this.fw * this.fh);

    const offCtx = this.offscreen.getContext('2d') as any;
    this.imgData = offCtx.createImageData(this.fw, this.fh);

    this.buildPalette(palette);
  }

  private step(bass: number, energy: number, isBeat: boolean, waveform: Float32Array): void {
    const W = this.fw;
    const H = this.fh;
    const c = this.cells!;

    // Source row: leave a small tail below for smooth downward taper
    const srcRow = H - 5;

    // --- Heat source: narrow Gaussian centered horizontally ---
    const cx = W * 0.5;
    const sigma = W * (0.05 + bass * 0.09);
    const sigma2 = sigma * sigma * 2;
    const baseHeat = Math.min(255, 170 + bass * 80 + (isBeat ? 55 : 0));
    const waveLen = waveform.length || 512;

    for (let x = 0; x < W; x++) {
      const dx = x - cx;
      const gauss = Math.exp(-(dx * dx) / sigma2);
      const wi = Math.floor((x / W) * waveLen) % waveLen;
      const wv = (waveform[wi] ?? 0) * 18;
      const raw = gauss * (baseHeat + wv + Math.random() * 18 - 9);
      const heat = raw < 0 ? 0 : raw > 255 ? 255 : raw;

      // Source row + decaying tail → smooth downward tip instead of hard cut
      c[srcRow * W + x]       = heat;
      c[(srcRow + 1) * W + x] = heat * 0.45 | 0;
      c[(srcRow + 2) * W + x] = heat * 0.15 | 0;
      c[(srcRow + 3) * W + x] = heat * 0.001 | 0;
      if (srcRow + 4 < H) c[(srcRow + 4) * W + x] = 0;
    }

    // --- Cellular automaton: heat spreads upward with cooling ---
    // Wind is very subtle — just enough for organic turbulence, not a lean
    this.windPhase += 0.018;
    const wind = Math.sin(this.windPhase) * 0.18;

    const cooling = 1.2 + (1 - energy) * 4;

    for (let y = 0; y < srcRow; y++) {
      for (let x = 0; x < W; x++) {
        const xs = x + wind;
        const xL = xs - 1 < 0 ? 0 : xs - 1 >= W ? W - 1 : (xs - 1) | 0;
        const xC = xs     < 0 ? 0 : xs     >= W ? W - 1 :  xs      | 0;
        const xR = xs + 1 < 0 ? 0 : xs + 1 >= W ? W - 1 : (xs + 1) | 0;

        const row1 = (y + 1) * W;
        const row2 = y + 2 <= srcRow ? (y + 2) * W : row1;

        const avg = (c[row1 + xC] + c[row1 + xL] + c[row1 + xR] + c[row2 + xC]) >> 2;
        const cooled = avg - Math.random() * cooling;
        c[y * W + x] = cooled < 1 ? 0 : cooled > 255 ? 255 : cooled;
      }
    }
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    if (!this.offscreen) {
      this.init(width, height, palette);
    }

    // Rebuild palette if the user changed it
    if (palette.join(',') !== this.lastPaletteKey) {
      this.buildPalette(palette);
    }

    this.step(data.bass, data.energy, data.isBeat, data.waveform);

    const W = this.fw;
    const H = this.fh;
    const buf = this.imgData!.data;
    const pal = this.pal;
    const cells = this.cells!;

    for (let i = 0; i < W * H; i++) {
      const heat = cells[i];
      const src = heat * 4;
      const dst = i * 4;
      buf[dst]     = pal[src];
      buf[dst + 1] = pal[src + 1];
      buf[dst + 2] = pal[src + 2];
      buf[dst + 3] = pal[src + 3];
    }

    const offCtx = this.offscreen!.getContext('2d') as any;
    offCtx.putImageData(this.imgData!, 0, 0);

    (ctx as any).imageSmoothingEnabled = true;
    (ctx as any).imageSmoothingQuality = 'high';
    ctx.drawImage(this.offscreen as any, 0, 0, width, height);
  }
}
