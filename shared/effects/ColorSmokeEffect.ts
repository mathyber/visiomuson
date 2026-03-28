import { BaseEffect, type EffectState } from './BaseEffect.js';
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

export class ColorSmokeEffect extends BaseEffect {
  readonly name = 'Color Smoke';

  private particles: SmokeParticle[] = [];
  private textures: CanvasLike[] = [];
  private particlesReady = false;
  private texturesReady = false;
  private lastPaletteKey = '';

  private initParticles(width: number, height: number, palette: string[]): void {
    this.particles = Array.from({ length: 18 }).map(() => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 80 + Math.random() * 120,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      colorIndex: Math.floor(Math.random() * palette.length),
    }));
    this.particlesReady = true;
    this.lastPaletteKey = palette.join(',');
  }

  private initTextures(palette: string[]): void {
    this.textures = palette.map((color) => this.createSmokeTexture(color));
    this.texturesReady = true;
  }

  private createSmokeTexture(color: string) {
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
    gradient.addColorStop(0.4, color + '88'); // полупрозрачный
    gradient.addColorStop(1, 'transparent');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    return canvas;
  }

  /** Advance particle state without drawing — for server pre-simulation. No canvas needed. */
  tick(data: AudioData, width: number, height: number, palette: string[]): void {
    if (!this.particlesReady) {
      this.initParticles(width, height, palette);
    }
    const energy = data.energy;
    const dt = (data.deltaTime ?? 1 / 30) * 30;
    const speed = 1 + energy * 2;
    for (const p of this.particles) {
      p.x += p.vx * speed * dt;
      p.y += p.vy * speed * dt;
      p.vx += (Math.random() - 0.5) * 0.02 * dt;
      p.vy += (Math.random() - 0.5) * 0.02 * dt;
      p.vx *= Math.pow(0.98, dt);
      p.vy *= Math.pow(0.98, dt);
      if (p.x < -150 || p.x > width + 150 || p.y < -150 || p.y > height + 150) {
        p.x = Math.random() * width;
        p.y = Math.random() * height;
      }
    }
  }

  getState(): EffectState {
    return {
      particles: this.particles.map(p => ({ ...p })),
    };
  }

  setState(state: EffectState): void {
    const incoming = state.particles as SmokeParticle[] | undefined;
    if (incoming && incoming.length > 0) {
      this.particles = incoming.map(p => ({ ...p }));
      this.particlesReady = true;
      // Textures must be recreated on next draw() call
      this.texturesReady = false;
    }
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[]
  ): void {
    const paletteKey = palette.join(',');

    // Particles: reinit only if never initialized. Palette changes don't reset positions —
    // colorIndex values are range-clamped with % in the draw loop below, keeping them safe.
    if (!this.particlesReady) {
      this.initParticles(width, height, palette);
    }
    // Textures: always recreate on palette change or after setState().
    if (!this.texturesReady || paletteKey !== this.lastPaletteKey) {
      this.initTextures(palette);
      this.lastPaletteKey = paletteKey;
    }

    const energy = data.energy;
    // dt=1 at 30 fps reference; scales physics and fade to be fps-independent
    const dt = (data.deltaTime ?? 1 / 30) * 30;

    // мягкое затухание (дымный шлейф) — нормализовано по fps
    const fadeAlpha = 1 - Math.pow(0.94, dt);
    ctx.fillStyle = `rgba(0, 0, 0, ${fadeAlpha})`;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.particles) {
      // движение (реакция на музыку)
      const speed = 1 + energy * 2;

      p.x += p.vx * speed * dt;
      p.y += p.vy * speed * dt;

      // лёгкий дрейф
      p.vx += (Math.random() - 0.5) * 0.02 * dt;
      p.vy += (Math.random() - 0.5) * 0.02 * dt;

      // ограничиваем скорость
      p.vx *= Math.pow(0.98, dt);
      p.vy *= Math.pow(0.98, dt);

      // респавн
      if (p.x < -150 || p.x > width + 150 || p.y < -150 || p.y > height + 150) {
        p.x = Math.random() * width;
        p.y = Math.random() * height;
      }

      // выбор текстуры
      const texture =
        this.textures[p.colorIndex % this.textures.length];

      // размер + реакция на энергию
      const radius = p.r * (0.7 + energy * 1.3);

      // прозрачность
      ctx.globalAlpha = 0.08 + energy * 0.18;

      // рисуем несколько слоёв → глубина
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