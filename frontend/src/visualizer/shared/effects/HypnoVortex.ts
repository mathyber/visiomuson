import { BaseEffect, type EffectState, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

export class HypnoVortex extends BaseEffect {
  readonly name = 'Hypno Vortex';

  private rotation = 0;

  tick(data: AudioData, _width: number, _height: number, _palette: string[]): void {
    this.rotation = (this.rotation + data.energy * 0.022 + 0.004) % (Math.PI * 2);
  }

  getState(): EffectState { return { rotation: this.rotation }; }
  setState(state: EffectState): void { this.rotation = state.rotation as number; }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const { active: crossingActive } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
    const speed = typeof params.rotationSpeed === 'number' ? params.rotationSpeed : 1;
    // плавное вращение (чем громче — тем быстрее)
    this.rotation += (data.energy * 0.022 + 0.004) * speed;
    this.rotation %= Math.PI * 2;

    ctx.save();
    ctx.translate(width / 2, height / 2);

    const maxRadius = Math.min(width, height) * 0.45;
    const resScale = Math.min(width, height) / 1080;
    const numRings = 12;

    for (let i = 0; i < numRings; i++) {
      const progress = (i + 1) / numRings;
      let radius = progress * maxRadius * (0.6 + data.energy * 0.7);

      // всплеск на бите
      if (crossingActive) radius *= 1.35;

      const color = palette[i % palette.length] ?? '#ffffff';

      ctx.strokeStyle = color;
      ctx.lineWidth = (3 + data.bass * 9) * resScale;
      ctx.shadowBlur = 25 * resScale;
      ctx.shadowColor = color;

      ctx.beginPath();
      const points = 140;
      const waveformLen = data.waveform.length || 512;

      for (let j = 0; j <= points; j++) {
        const angle = (j / points) * Math.PI * 2;

        // деформация волной
        const waveIndex = Math.floor((angle / (Math.PI * 2)) * waveformLen) % waveformLen;
        const wave = (data.waveform[waveIndex] || 0) * 28 * resScale * (1 + data.treble * 1.5);

        const dist = radius + wave * Math.sin(angle * 7 + this.rotation * 2.5);

        const x = Math.cos(angle + this.rotation * (i * 0.25 + 1)) * dist;
        const y = Math.sin(angle + this.rotation * (i * 0.25 + 1)) * dist;

        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // центральное свечение
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, maxRadius * 0.25);
    grad.addColorStop(0, palette[0] ?? '#ffffff');
    grad.addColorStop(1, 'transparent');
    ctx.shadowBlur = 60 * resScale;
    ctx.shadowColor = palette[0] ?? '#ffffff';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, maxRadius * 0.25 * (1 + data.energy), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export const hypnoVortexEffectDefinition = {
  ctor: HypnoVortex,
  icon: '🌀',
  label: { en: 'Hypno Vortex', ru: 'Гипно-вихрь' },
  category: 'perspective',
  audioBias: { bassBoost: 0.6, trebleBoost: 0.6, speed: 0.5 },
  stateful: true,
  params: {
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0,
      max: 5,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
