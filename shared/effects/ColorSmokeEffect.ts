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

function toUint32(value: number): number {
  return (Math.floor(value) >>> 0);
}

export class ColorSmokeEffect extends BaseEffect {
  readonly name = 'Color Smoke';

  private particles: SmokeParticle[] = [];
  private textures: CanvasLike[] = [];
  private particlesReady = false;
  private texturesReady = false;
  private lastPaletteKey = '';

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
  }

  private initParticles(width: number, height: number, palette: string[]): void {
    const colorCount = Math.max(1, palette.length);
    this.particles = Array.from({ length: 18 }).map(() => ({
      x: this.rand() * width,
      y: this.rand() * height,
      r: 80 + this.rand() * 120,
      vx: (this.rand() - 0.5) * 0.3,
      vy: (this.rand() - 0.5) * 0.3,
      colorIndex: Math.floor(this.rand() * colorCount),
    }));
    this.particlesReady = true;
    this.lastPaletteKey = palette.join(',');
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

  private advanceParticles(data: AudioData, width: number, height: number, palette: string[]): void {
    if (!this.particlesReady) {
      this.initParticles(width, height, palette);
    }
    const energy = data.energy;
    const dt = (data.deltaTime ?? 1 / 30) * 30;
    const speed = 1 + energy * 2;
    for (const p of this.particles) {
      p.x += p.vx * speed * dt;
      p.y += p.vy * speed * dt;
      p.vx += (this.rand() - 0.5) * 0.02 * dt;
      p.vy += (this.rand() - 0.5) * 0.02 * dt;
      p.vx *= Math.pow(0.98, dt);
      p.vy *= Math.pow(0.98, dt);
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
    if (!this.particlesReady) {
      this.initParticles(width, height, palette);
    }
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
  icon: '\u{1F4A8}',
  label: { en: 'Color Smoke', ru: '\u0426\u0432\u0435\u0442\u043d\u043e\u0439 \u0434\u044b\u043c' },
  audioBias: { bassBoost: 0.7, trebleBoost: 0.3, speed: 0.6 },
  stateful: true,
  params: {
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: '\u0421\u0438\u0434' },
      default: 1337,
      min: 0,
      max: 9999,
      step: 1,
      ui: 'input',
    },
  },
} satisfies EffectDefinition;
