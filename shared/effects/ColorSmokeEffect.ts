import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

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
  private initialized = false;

  private init(width: number, height: number) {
    this.particles = Array.from({ length: 25 }).map(() => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 50 + Math.random() * 80,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      colorIndex: Math.floor(Math.random() * 5),
    }));
    this.initialized = true;
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    if (!this.initialized) {
      this.init(width, height);
    }

    // легкий fade вместо полной очистки — дает "шлейф дыма"
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 0, width, height);

    const energy = data.energy;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.particles) {
      // движение
      p.x += p.vx * (1 + energy * 2);
      p.y += p.vy * (1 + energy * 2);

      // выход за границы → респавн
      if (p.x < -100 || p.x > width + 100 || p.y < -100 || p.y > height + 100) {
        p.x = Math.random() * width;
        p.y = Math.random() * height;
      }

      const color = palette[p.colorIndex % palette.length] ?? '#ffffff';

      const radius = p.r * (0.8 + energy * 1.5);

      ctx.beginPath();
      ctx.globalAlpha = 0.05 + energy * 0.15;
      ctx.fillStyle = color;

      // blur-like эффект через много слоев
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * (1 + i * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}