import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';
import { toRgba, resolveCrossings } from '../renderUtils.js';
import { layerKeyToSeed32 } from './layerInstanceSeed.js';

type Ribbon = {
  angle: number;
  baseRadius: number;
  thickness: number;
  speed: number;
  wobble: number;
  phase: number;
  colorIndex: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  colorIndex: number;
};

export class AuroraBloom extends BaseEffect {
  readonly name = 'Aurora Bloom';

  private ribbons: Ribbon[] = [];
  private sparks: Spark[] = [];
  private glowTextures: CanvasLike[] = [];
  private ribbonsReady = false;
  private texturesReady = false;
  private lastPaletteKey = '';
  private lastW = 0;
  private lastH = 0;
  /** LCG state; seeded in `reseedFromLayerKey` (per-layer) or left default for unused singletons. */
  private rng = 0x9e3779b9;

  private rand(): number {
    this.rng = (1664525 * this.rng + 1013904223) % 0x100000000;
    return this.rng / 0x100000000;
  }

  override reseedFromLayerKey(layerKey: string): void {
    this.rng = layerKeyToSeed32(`aurorabloom:${layerKey}`);
    this.ribbons = [];
    this.ribbonsReady = false;
    this.sparks = [];
  }

  private initRibbons(width: number, height: number, palette: string[]): void {
    const minDim = Math.min(width, height);
    const count = 7;
    this.ribbons = Array.from({ length: count }, (_, i) => ({
      angle: this.rand() * Math.PI * 2,
      baseRadius: minDim * (0.12 + (i / count) * 0.4 + this.rand() * 0.06),
      thickness: minDim * (0.012 + this.rand() * 0.02),
      speed: (this.rand() * 0.6 + 0.2) * (this.rand() > 0.5 ? 1 : -1),
      wobble: minDim * (0.02 + this.rand() * 0.04),
      phase: this.rand() * Math.PI * 2,
      colorIndex: Math.floor(this.rand() * Math.max(1, palette.length)),
    }));
    this.ribbonsReady = true;
  }

  private initTextures(palette: string[]): void {
    const colors = palette.length > 0 ? palette : ['#ffffff'];
    this.glowTextures = colors.map((color) => this.createGlowTexture(color));
    this.texturesReady = true;
  }

  private createGlowTexture(color: string): CanvasLike {
    const size = 256;
    const canvas = createOffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, toRgba(color, 0.95));
    grad.addColorStop(0.5, toRgba(color, 0.55));
    grad.addColorStop(1, toRgba(color, 0));

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  private ensureRibbons(width: number, height: number, palette: string[]): void {
    if (!this.ribbonsReady) {
      this.initRibbons(width, height, palette);
      this.lastW = width;
      this.lastH = height;
      return;
    }
    // baseRadius/thickness/wobble are sized once, in px, against minDim at whatever resolution
    // the ribbons happened to first spawn at — never revisited since. Without this, switching the
    // canvas to a different resolution left the ribbons' geometry stuck at their original px
    // size while everything else in draw() (bloom, sparks, vignette) recomputes fresh from the
    // CURRENT minDim every frame, so the ribbons alone drift out of proportion with the frame.
    // Rescale by the minDim ratio instead of re-rolling from scratch, so angle/phase/speed
    // (ongoing audio-driven animation state) aren't perturbed by a resolution change.
    if (this.lastW > 0 && this.lastH > 0 && (this.lastW !== width || this.lastH !== height)) {
      const rScale = Math.min(width, height) / Math.min(this.lastW, this.lastH);
      for (const r of this.ribbons) {
        r.baseRadius *= rScale;
        r.thickness *= rScale;
        r.wobble *= rScale;
      }
    }
    this.lastW = width;
    this.lastH = height;
  }

  private ensureTextures(palette: string[]): void {
    const paletteKey = palette.join(',');
    if (!this.texturesReady || paletteKey !== this.lastPaletteKey) {
      this.initTextures(palette);
      this.lastPaletteKey = paletteKey;
    }
  }

  private advanceState(data: AudioData, width: number, height: number, palette: string[], crossingLevel = 0, timbreReactivity = 0): void {
    this.ensureRibbons(width, height, palette);

    const dt = (data.deltaTime ?? 1 / 30) * 30;
    const bass = Number.isFinite(data.bass) ? data.bass : 0;
    const treble = Number.isFinite(data.treble) ? data.treble : 0;
    const energy = Number.isFinite(data.energySmoothed) ? data.energySmoothed : 0;
    // Noisy/percussive passages jitter ribbon phase instead of flowing smoothly; 0 when timbreReactivity is off.
    const noiseRatio = Number.isFinite(data.noiseRatio) ? data.noiseRatio : 0;
    const tonalRatio = Number.isFinite(data.tonalRatio) ? data.tonalRatio : 0;
    const phaseJitter = noiseRatio * timbreReactivity;

    for (const r of this.ribbons) {
      r.angle += r.speed * (0.35 + bass * 1.2) * dt;
      r.phase += (0.6 + treble * 1.1) * dt + (this.rand() - 0.5) * phaseJitter * 2 * dt;
    }

    // Update sparks
    const minDim = Math.min(width, height);
    const decay = (0.04 + energy * 0.08) * dt;
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= decay;
    }
    this.sparks = this.sparks.filter(s =>
      s.life > 0 &&
      s.x > -minDim * 0.2 &&
      s.x < width + minDim * 0.2 &&
      s.y > -minDim * 0.2 &&
      s.y < height + minDim * 0.2
    );

    // Spawn sparks from transients / beats
    const flux = Number.isFinite(data.spectralFlux) ? data.spectralFlux : 0;
    const onset = Number.isFinite(data.onsetStrength) ? data.onsetStrength : 0;
    const beat = crossingLevel;
    const spawnPower = Math.min(1, flux * 0.8 + onset * 0.7 + beat * 0.6);
    const spawnCount = Math.min(5, Math.floor(spawnPower * 6));
    if (spawnCount > 0 && this.sparks.length < 120) {
      const cx = width / 2;
      const cy = height / 2;
      const room = 120 - this.sparks.length;
      for (let i = 0; i < Math.min(spawnCount, room); i++) {
        const a = this.rand() * Math.PI * 2;
        const speed = (0.4 + this.rand() * 1.2) * (0.006 + energy * 0.01) * minDim * (1 + tonalRatio * timbreReactivity * 0.6);
        this.sparks.push({
          x: cx + (this.rand() - 0.5) * minDim * 0.4,
          y: cy + (this.rand() - 0.5) * minDim * 0.3,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 1,
          size: minDim * (0.004 + this.rand() * 0.01),
          colorIndex: Math.floor(this.rand() * Math.max(1, palette.length)),
        });
      }
    }
  }

  tick(data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const timbreReactivity = typeof params.timbreReactivity === 'number' ? params.timbreReactivity : 0;
    this.advanceState(data, width, height, palette, data.crossings[0]?.level ?? 0, timbreReactivity);
  }

  getState(): EffectState {
    return {
      ribbons: this.ribbons.map(r => ({ ...r })),
      sparks: this.sparks.map(s => ({ ...s })),
      rng: this.rng,
      lastW: this.lastW,
      lastH: this.lastH,
    };
  }

  setState(state: EffectState): void {
    const incomingRibbons = state.ribbons as Ribbon[] | undefined;
    const incomingSparks = state.sparks as Spark[] | undefined;
    if (incomingRibbons && incomingRibbons.length > 0) {
      this.ribbons = incomingRibbons.map(r => ({ ...r }));
      this.ribbonsReady = true;
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (incomingSparks && incomingSparks.length > 0) {
      this.sparks = incomingSparks.map(s => ({ ...s }));
    }
    if (typeof state.rng === 'number') {
      this.rng = state.rng;
    }
    this.texturesReady = false;
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const { level: crossingLevel } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const timbreReactivity = typeof params.timbreReactivity === 'number' ? params.timbreReactivity : 0;
    this.advanceState(data, width, height, palette, crossingLevel, timbreReactivity);
    this.ensureTextures(palette);

    const minDim = Math.min(width, height);
    const cx = width / 2;
    const cy = height / 2;
    const energy = Number.isFinite(data.energySmoothed) ? data.energySmoothed : 0;
    const bass = Number.isFinite(data.bass) ? data.bass : 0;
    const treble = Number.isFinite(data.treble) ? data.treble : 0;

    const c0 = palette[0] ?? '#7aa2ff';
    const c1 = palette[1] ?? c0;
    const c2 = palette[2] ?? c1;

    ctx.fillStyle = '#00000000';
    ctx.fillRect(0, 0, width, height);

    const back = ctx.createLinearGradient(0, 0, 0, height);
    back.addColorStop(0, toRgba(c0, 0.08 + energy * 0.2));
    back.addColorStop(0.5, toRgba(c1, 0.06 + bass * 0.22));
    back.addColorStop(1, toRgba(c2, 0.1 + treble * 0.24));
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);

    // Vignette
    const vignette = ctx.createRadialGradient(cx, cy, minDim * 0.2, cx, cy, minDim * 0.75);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const ribbonLen = minDim * 1.4;
    const steps = 14;

    for (const r of this.ribbons) {
      const radius = r.baseRadius + Math.sin(r.phase * 0.7) * r.wobble * (0.45 + energy * 0.8);
      const thickness = r.thickness * (0.7 + energy * 1.4);
      const texture = this.glowTextures[r.colorIndex % this.glowTextures.length];

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(r.angle);
      ctx.translate(0, radius);

      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const x = (t - 0.5) * ribbonLen;
        const wave = Math.sin(t * Math.PI * 2 + r.phase) * r.wobble * (0.5 + treble);
        const sx = thickness * 6;
        const sy = thickness * 1.8;
        ctx.globalAlpha = (0.08 + energy * 0.28) * (0.6 + Math.sin(r.phase + t * 3) * 0.4);
        ctx.drawImage(texture, x - sx / 2, wave - sy / 2, sx, sy);
      }
      ctx.restore();
    }

    // Central bloom
    const bloomR = minDim * (0.12 + energy * 0.18);
    const bloom = ctx.createRadialGradient(cx, cy, 0, cx, cy, bloomR);
    bloom.addColorStop(0, toRgba(c0, 0.95));
    bloom.addColorStop(0.6, toRgba(c1, 0.5 + bass * 0.3));
    bloom.addColorStop(1, toRgba(c2, 0));
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(cx, cy, bloomR, 0, Math.PI * 2);
    ctx.fill();

    // Sparks
    for (const s of this.sparks) {
      const texture = this.glowTextures[s.colorIndex % this.glowTextures.length];
      const size = s.size * (0.7 + energy);
      ctx.globalAlpha = Math.max(0, s.life) * 0.6;
      ctx.drawImage(texture, s.x - size, s.y - size, size * 2, size * 2);
    }

    // Crossing ring
    const flash = crossingLevel;
    if (flash > 0.01) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = toRgba(c1, 0.25 + flash * 0.6);
      ctx.lineWidth = minDim * 0.002 + flash * minDim * 0.018;
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * (0.2 + flash * 0.25), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export const auroraBloomEffectDefinition = {
  ctor: AuroraBloom,
  icon: '✶',
  label: { en: 'Aurora Bloom', ru: 'Aurora Bloom' },
  category: 'light',
  fullscreen: true,
  audioBias: { bassBoost: 0.7, trebleBoost: 1.1, speed: 0.7 },
  stateful: true,
  params: {
    timbreReactivity: {
      type: 'number',
      label: { en: 'Timbre reactivity', ru: 'Реакция на тембр' },
      default: 0,
      min: 0,
      max: 1,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
