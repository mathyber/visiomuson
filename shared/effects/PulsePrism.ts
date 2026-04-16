import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { toRgba } from '../renderUtils.js';

export class PulsePrism extends BaseEffect {
  readonly name = 'Pulse Prism';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);

    const pitchHz = Number.isFinite(data.pitchHz) ? data.pitchHz : 0;
    const pitch = pitchHz > 0 ? pitchHz : 220;
    const pitchNorm = Math.max(0, Math.min(1, (Math.log2(pitch) - 6) / 4));
    const tonal = Math.max(0, Math.min(1, Number.isFinite(data.tonalRatio) ? data.tonalRatio : 0));
    const noise = Math.max(0, Math.min(1, Number.isFinite(data.noiseRatio) ? data.noiseRatio : 0));
    const beat = Math.max(0, Math.min(1, Number.isFinite(data.beatStrength) ? data.beatStrength : 0));
    const onset = Math.max(0, Math.min(1, Number.isFinite(data.onsetStrength) ? data.onsetStrength : 0));
    const conf = Math.max(0, Math.min(1, Number.isFinite(data.beatConfidence) ? data.beatConfidence : 0));
    const stability = Math.max(0, Math.min(1, Number.isFinite(data.tempoStability) ? data.tempoStability : 0));
    const trans = Math.max(0, Math.min(1, Number.isFinite(data.transientRate) ? data.transientRate : 0));

    const energySmooth = Number.isFinite(data.energySmoothed) ? data.energySmoothed : 0;

    const c0 = palette[0] ?? '#ffffff';
    const c1 = palette[1] ?? c0;
    const c2 = palette[2] ?? c1;
    const c3 = palette[3] ?? c2;

    // Background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = toRgba(c0, 0.18 + energySmooth * 0.22);
    ctx.fillRect(0, 0, width, height);

    // Soft prism gradient
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.55);
    grad.addColorStop(0, toRgba(c1, 0.35 + tonal * 0.35));
    grad.addColorStop(0.6, toRgba(c2, 0.18 + tonal * 0.2));
    grad.addColorStop(1, toRgba(c3, 0.05 + noise * 0.1));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, minDim * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Beat rings
    const ringBase = minDim * (0.16 + data.energySmoothed * 0.12);
    for (let i = 0; i < 3; i++) {
      const r = ringBase + i * minDim * 0.09 + beat * minDim * 0.06;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      const rc = i === 0 ? c1 : (i === 1 ? c2 : c3);
      ctx.strokeStyle = toRgba(rc, 0.22 + conf * 0.35);
      ctx.lineWidth = 2 + i + beat * 6;
      ctx.stroke();
    }

    // Central orb (pitch + energy)
    const orbR = minDim * (0.05 + pitchNorm * 0.08 + data.energy * 0.08);
    const orb = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR);
    orb.addColorStop(0, toRgba(c0, 0.95));
    orb.addColorStop(0.6, toRgba(c1, 0.6));
    orb.addColorStop(1, toRgba(c2, 0));
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
    ctx.fill();

    // Transient ribbon
    const ribbonY = cy + minDim * 0.18;
    const ribbonH = minDim * (0.04 + trans * 0.08);
    const ribbonGrad = ctx.createLinearGradient(0, ribbonY, width, ribbonY);
    ribbonGrad.addColorStop(0, c2);
    ribbonGrad.addColorStop(1, c3);
    ctx.fillStyle = ribbonGrad;
    ctx.globalAlpha = 0.35 + trans * 0.4;
    ctx.fillRect(width * 0.08, ribbonY - ribbonH / 2, width * 0.84, ribbonH);
    ctx.globalAlpha = 1;

    // Flux border
    if (onset > 0.06) {
      const a = Math.min(1, (onset - 0.06) / 0.25);
      ctx.strokeStyle = toRgba(c1, 0.25 + a * 0.6);
      ctx.lineWidth = 2 + a * 10;
      ctx.strokeRect(minDim * 0.02, minDim * 0.02, width - minDim * 0.04, height - minDim * 0.04);
    }

    // Tempo stability meter
    const meterW = minDim * 0.28;
    const meterH = 6 + stability * 6;
    ctx.fillStyle = toRgba(c0, 0.15);
    ctx.fillRect(cx - meterW / 2, height - minDim * 0.08, meterW, meterH);
    ctx.fillStyle = toRgba(c1, 0.8);
    ctx.fillRect(cx - meterW / 2, height - minDim * 0.08, meterW * stability, meterH);
  }
}

export const pulsePrismEffectDefinition = {
  ctor: PulsePrism,
  icon: '?',
  label: { en: 'Pulse Prism', ru: '\u041f\u0443\u043b\u044c\u0441-\u043f\u0440\u0438\u0437\u043c\u0430' },
  audioBias: { bassBoost: 0.9, trebleBoost: 0.9, speed: 0.8 },
} satisfies EffectDefinition;
