import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';

type SmokeParticle = {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  colorIndex: number;
};

const DEFAULT_SEED = 1337;

/** Below this, particle coords degenerate to a corner — wait for a real layout. */
const MIN_LAYOUT_DIM = 24;

function toUint32(value: number): number {
  return (Math.floor(value) >>> 0);
}

function isFinitePositiveDim(value: number): boolean {
  return Number.isFinite(value) && value >= MIN_LAYOUT_DIM;
}

export class ColorSmokeEffect extends BaseEffect {
  readonly name = 'Color Glints';

  private particles: SmokeParticle[] = [];
  private textures: CanvasLike[] = [];
  private particlesReady = false;
  private texturesReady = false;
  private lastPaletteKey = '';

  /** Canvas size used for the current particle layout (0 = unknown / restored checkpoint). */
  private particleLayoutW = 0;
  private particleLayoutH = 0;

  private seed = toUint32(DEFAULT_SEED);
  private rng = this.seed;

  private rand(): number {
    this.rng = (1664525 * this.rng + 1013904223) >>> 0;
    return this.rng / 0x100000000;
  }

  private resolveSeed(params: EffectParams = {}): number {
    const raw = params.seed;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return toUint32(DEFAULT_SEED);
    }
    return toUint32(raw);
  }

  private ensureSeed(params?: EffectParams): void {
    const nextSeed = this.resolveSeed(params);
    if (nextSeed === this.seed) return;
    this.seed = nextSeed;
    this.rng = nextSeed;
    this.particles = [];
    this.particlesReady = false;
    this.particleLayoutW = 0;
    this.particleLayoutH = 0;
  }

  private initParticles(width: number, height: number, palette: string[]): void {
    // Reset to the seed on every call, not just on an explicit seed change — this is also
    // re-triggered by ensureParticleLayout() on any ≥5% canvas resize (e.g. the live-preview
    // buffer settling across a few ResizeObserver callbacks while the container layout
    // converges). Without the reset, that resize-triggered call reused whatever `rng` state was
    // left over from prior rand() draws (init + turbulence), so the resulting particle layout
    // depended on real-time resize/frame timing instead of purely on the seed — same seed, but a
    // different glint pattern on every run at any resolution that actually goes through such a
    // mid-layout resize.
    this.rng = this.seed;
    const colorCount = Math.max(1, palette.length);
    const scale = Math.min(width, height) / 1080;
    this.particles = Array.from({ length: 18 }).map(() => ({
      x: this.rand() * width,
      y: this.rand() * height,
      r: (80 + this.rand() * 120) * scale,
      vx: (this.rand() - 0.5) * 0.3,
      vy: (this.rand() - 0.5) * 0.3,
      colorIndex: Math.floor(this.rand() * colorCount),
    }));
    this.particlesReady = true;
    this.particleLayoutW = width;
    this.particleLayoutH = height;
  }

  private initTextures(palette: string[]): void {
    this.textures = palette.map((color) => this.createSmokeTexture(color));
    this.texturesReady = true;
  }

  private createSmokeTexture(color: string): CanvasLike {
    const size = 256;
    const canvas = createOffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d')!;

    const gradient = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );

    gradient.addColorStop(0, color);
    gradient.addColorStop(0.4, `${color}88`);
    gradient.addColorStop(1, 'transparent');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    return canvas;
  }

  /**
   * Re-spawn layout after a bad first layout (tiny canvas) or when preview/export resolution changes.
   * Does not wipe checkpoint-restored particles until we know the canvas really resized (>5%).
   */
  private ensureParticleLayout(width: number, height: number, palette: string[]): boolean {
    if (!isFinitePositiveDim(width) || !isFinitePositiveDim(height)) {
      return false;
    }

    let layoutStale = false;
    if (this.particleLayoutW > 0 && this.particleLayoutH > 0) {
      const rw = Math.abs(width - this.particleLayoutW) / this.particleLayoutW;
      const rh = Math.abs(height - this.particleLayoutH) / this.particleLayoutH;
      layoutStale = rw >= 0.05 || rh >= 0.05;
    }

    if (!this.particlesReady || layoutStale) {
      this.initParticles(width, height, palette);
      return true;
    }

    if (this.particlesReady && this.particleLayoutW === 0 && this.particleLayoutH === 0) {
      this.particleLayoutW = width;
      this.particleLayoutH = height;
    }

    return true;
  }

  private advanceParticles(data: AudioData, width: number, height: number, palette: string[]): void {
    if (!this.ensureParticleLayout(width, height, palette)) {
      return;
    }
    const energy = data.energy;
    const dt = (data.deltaTime ?? 1 / 30) * 30;
    const speed = 1 + energy * 2;
    const e = Math.min(1, Math.max(0, energy));
    // Extra diffusion when motion is slow so blobs don't freeze into one corner forever.
    const turbulence = 0.035 * dt * (0.35 + (1 - e) * 0.65);
    for (const p of this.particles) {
      p.x += p.vx * speed * dt;
      p.y += p.vy * speed * dt;
      p.vx += (this.rand() - 0.5) * turbulence;
      p.vy += (this.rand() - 0.5) * turbulence;
      p.vx *= Math.pow(0.985, dt);
      p.vy *= Math.pow(0.985, dt);
      const vmin = 0.018 * (0.5 + e);
      const spd = Math.hypot(p.vx, p.vy);
      if (spd < vmin && spd > 1e-8) {
        const s = vmin / spd;
        p.vx *= s;
        p.vy *= s;
      } else if (spd <= 1e-8) {
        p.vx = (this.rand() - 0.5) * 0.12;
        p.vy = (this.rand() - 0.5) * 0.12;
      }
      if (p.x < -150 || p.x > width + 150 || p.y < -150 || p.y > height + 150) {
        p.x = this.rand() * width;
        p.y = this.rand() * height;
      }
    }
  }

  tick(data: AudioData, width: number, height: number, palette: string[], params?: EffectParams): void {
    this.ensureSeed(params);
    this.advanceParticles(data, width, height, palette);
  }

  getState(): EffectState {
    return {
      particles: this.particles.map(p => ({ ...p })),
      seed: this.seed,
      rng: this.rng,
      particleCanvasW: this.particleLayoutW,
      particleCanvasH: this.particleLayoutH,
    };
  }

  setState(state: EffectState): void {
    if (typeof state.seed === 'number' && Number.isFinite(state.seed)) {
      this.seed = toUint32(state.seed);
      this.rng = this.seed;
    }
    if (typeof state.rng === 'number' && Number.isFinite(state.rng)) {
      this.rng = toUint32(state.rng);
    }
    const incoming = state.particles as SmokeParticle[] | undefined;
    if (Array.isArray(incoming)) {
      this.particles = incoming.map(p => ({ ...p }));
      this.particlesReady = incoming.length > 0;
      this.texturesReady = false;
      const cw = state.particleCanvasW as number | undefined;
      const ch = state.particleCanvasH as number | undefined;
      if (typeof cw === 'number' && typeof ch === 'number' && Number.isFinite(cw) && Number.isFinite(ch)) {
        this.particleLayoutW = cw;
        this.particleLayoutH = ch;
      } else {
        this.particleLayoutW = 0;
        this.particleLayoutH = 0;
      }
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
    this.ensureSeed(params);

    const paletteKey = palette.join(',');
    if (!this.texturesReady || paletteKey !== this.lastPaletteKey) {
      this.initTextures(palette);
      this.lastPaletteKey = paletteKey;
    }

    this.advanceParticles(data, width, height, palette);

    const energy = data.energy;
    const dt = (data.deltaTime ?? 1 / 30) * 30;

    const fadeAlpha = 1 - Math.pow(0.94, dt);
    ctx.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const textureCount = this.textures.length;
    if (textureCount === 0) {
      ctx.restore();
      return;
    }
    for (const p of this.particles) {
      const texture = this.textures[p.colorIndex % textureCount];
      const radius = p.r * (0.7 + energy * 1.3);

      ctx.globalAlpha = 0.08 + energy * 0.18;

      for (let i = 0; i < 2; i++) {
        const scale = 1 + i * 0.4;
        const size = radius * 2 * scale;
        ctx.drawImage(
          texture,
          p.x - (radius * scale),
          p.y - (radius * scale),
          size,
          size
        );
      }
    }

    ctx.restore();
  }
}

export const colorSmokeEffectDefinition = {
  ctor: ColorSmokeEffect,
  icon: '💨',
  label: { en: 'Color Glints', ru: 'Цветные блики' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 0.7, trebleBoost: 0.3, speed: 0.6 },
  stateful: true,
  params: {
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: 'Сид' },
      default: 1337,
      min: 0,
      max: 9999,
      step: 1,
      ui: 'input',
    },
  },
} satisfies EffectDefinition;
