import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

export class HeartPulseEffect extends BaseEffect {
  readonly name = 'Heart Pulse';

  private clockSec = 0;
  private beatProgressSec = -1;
  private beatAmp = 0;
  private impactEnvelope = 0;

  private getHeartPoint(x: number, y: number, size: number, t: number): { x: number; y: number } {
    const hw = size * 1.0;
    const hh = size * 1.2;

    const p0 = { x, y: y - hh * 0.2 };
    const p1 = { x: x - hw * 0.3, y: y - hh * 0.55 };
    const p2 = { x: x - hw * 1.0, y: y - hh * 0.45 };
    const p3 = { x: x - hw * 1.0, y: y + hh * 0.1 };

    const p4 = { x: x - hw * 1.0, y: y + hh * 0.5 };
    const p5 = { x: x - hw * 0.5, y: y + hh * 0.85 };
    const p6 = { x, y: y + hh * 1.1 };

    const p7 = { x: x + hw * 0.5, y: y + hh * 0.85 };
    const p8 = { x: x + hw * 1.0, y: y + hh * 0.5 };
    const p9 = { x: x + hw * 1.0, y: y + hh * 0.1 };

    const p10 = { x: x + hw * 1.0, y: y - hh * 0.45 };
    const p11 = { x: x + hw * 0.3, y: y - hh * 0.55 };
    const p12 = p0;

    const seg = Math.min(3, Math.floor(t * 4));
    const localT = t * 4 - seg;

    if (seg === 0) return cubicPoint(p0, p1, p2, p3, localT);
    if (seg === 1) return cubicPoint(p3, p4, p5, p6, localT);
    if (seg === 2) return cubicPoint(p6, p7, p8, p9, localT);
    return cubicPoint(p9, p10, p11, p12, localT);
  }

  private drawHeartSpectrumRays(
    ctx: Ctx2D,
    data: AudioData,
    cx: number,
    cy: number,
    size: number,
    palette: string[],
    heartDrive: number,
    spectrumFloorCut: number,
    params: EffectParams = {},
  ): void {
    const spectrum = data.octaveBands;
    const rayCountPerSide = 70;
    const maxRayLength = size * (0.55 + heartDrive * 0.35);
    const floorCut = clamp01(spectrumFloorCut);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';

    for (let side = 0; side < 2; side++) {
      const isLeft = side === 0;

      for (let i = 0; i < rayCountPerSide; i++) {
        const t = i / Math.max(1, rayCountPerSide - 1);

        const valueRaw = sampleSpectrumWithFloorCut(spectrum, t, floorCut);
        const value = clamp01(valueRaw);

        if (value <= 0.01) continue;

        // Левая половина: t 0..1 идёт от верхней выемки к нижнему кончику.
        // Правая половина: тот же t 0..1 идёт от верхней выемки к нижнему кончику,
        // поэтому спектр зеркальный, а не растянутый по всему сердцу.
        const heartT = isLeft
          ? t * 0.5
          : 1 - t * 0.5;

        const p = this.getHeartPoint(cx, cy, size, heartT);

        const nxRaw = p.x - cx;
        const nyRaw = p.y - cy;
        const nLen = Math.max(1e-4, Math.hypot(nxRaw, nyRaw));
        const nx = nxRaw / nLen;
        const ny = nyRaw / nLen;

        const spacingFix = Math.sin(t * Math.PI);
        const edgeFade = Math.max(0.18, Math.min(1, spacingFix * 3.5));

        // начинаем луч не прямо из контура, а чуть снаружи
        const startOffset = Math.max(4, size * 0.035);
        const x1 = p.x + nx * startOffset;
        const y1 = p.y + ny * startOffset;

        const gamma =
          typeof params.spectrumPower === 'number' ? params.spectrumPower : 2.2;
        const boosted = Math.pow(value, gamma);

        const rayLength = boosted * maxRayLength * edgeFade;
        const x2 = x1 + nx * rayLength;
        const y2 = y1 + ny * rayLength;

        const color = interpolatePaletteColor(palette, t);

        const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(0.18, dimColor(color, 0.08));
        gradient.addColorStop(1, color);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);

        ctx.strokeStyle = gradient;
        ctx.lineWidth = Math.max(1, size * 0.01 * (0.55 + value));
        ctx.globalAlpha = 0.72 * edgeFade;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawPreciseHeart(c: Ctx2D, x: number, y: number, size: number): void {
    const hw = size * 1.0;
    const hh = size * 1.2;
    const notchY = y - hh * 0.2;
    const tipY = y + hh * 1.1;

    c.beginPath();
    c.moveTo(x, notchY);

    c.bezierCurveTo(
      x - hw * 0.3, y - hh * 0.55,
      x - hw * 1.0, y - hh * 0.45,
      x - hw * 1.0, y + hh * 0.1,
    );

    c.bezierCurveTo(
      x - hw * 1.0, y + hh * 0.5,
      x - hw * 0.5, y + hh * 0.85,
      x, tipY,
    );

    c.bezierCurveTo(
      x + hw * 0.5, y + hh * 0.85,
      x + hw * 1.0, y + hh * 0.5,
      x + hw * 1.0, y + hh * 0.1,
    );

    c.bezierCurveTo(
      x + hw * 1.0, y - hh * 0.45,
      x + hw * 0.3, y - hh * 0.55,
      x, notchY,
    );

    c.closePath();
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const lineWidth = typeof params.lineWidth === 'number' ? params.lineWidth : 6;
    const dashWidth = typeof params.dashWidth === 'number' ? params.dashWidth : 2;
    const glowIntensity = typeof params.glowIntensity === 'number' ? params.glowIntensity : 1;
    const minSize = typeof params.minSize === 'number' ? params.minSize : 100;
    const spectrumFloorCut =
      typeof params.spectrumFloorCut === 'number' ? params.spectrumFloorCut : 0.5;

    const minDim = Math.min(width, height);
    const baseSize = Math.max(minSize, minDim * 0.16);

    const dt = Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    this.clockSec += dt;

    if (data.isBeat) {
      this.beatProgressSec = 0;
      this.beatAmp = clamp01(data.beatStrength || 1);
    }

    const beatCycleSec = 0.34;
    let beatPulse = 0;

    if (this.beatProgressSec >= 0) {
      this.beatProgressSec += dt;

      if (this.beatProgressSec >= beatCycleSec) {
        this.beatProgressSec = -1;
      } else {
        beatPulse = heartbeatEnvelope(this.beatProgressSec / beatCycleSec) * this.beatAmp;
      }
    }

    const envAttack = 1 - Math.exp(-dt / 0.03);
    const envRelease = Math.exp(-dt / 0.2);
    const beatSignal = data.isBeat ? this.beatAmp : 0;

    if (beatSignal >= this.impactEnvelope) {
      this.impactEnvelope += (beatSignal - this.impactEnvelope) * envAttack;
    } else {
      this.impactEnvelope *= envRelease;
    }

    const smoothEnergy = clamp01(data.energySmoothed);

    const heartDrive = clamp01(
      beatPulse * 0.95 +
      this.impactEnvelope * 0.45,
    );

    const size = baseSize * (1 + heartDrive * 0.6);
    const cx = width / 2;
    const cy = height / 2 - size * 0.24 - heartDrive * minDim * 0.018;

    this.drawHeartSpectrumRays(ctx, data, cx, cy, size, palette, heartDrive, spectrumFloorCut, params);

    const mainColor = palette[0] ?? '#ff3b5c';
    const accentColor = palette[1] ?? mainColor;
    const coreLineWidth = lineWidth * (1 + heartDrive * 0.25);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (glowIntensity > 0) {
      const glow = (10 + size * 0.15 + heartDrive * 28 + smoothEnergy * 10) * glowIntensity;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = mainColor;
      ctx.shadowBlur = glow;
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = coreLineWidth;
      this.drawPreciseHeart(ctx, cx, cy, size);
      ctx.stroke();

      ctx.shadowBlur = glow * 0.35;
      ctx.lineWidth = Math.max(1, coreLineWidth * 0.65);
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = coreLineWidth;
    this.drawPreciseHeart(ctx, cx, cy, size);
    ctx.stroke();

    if (beatPulse > 0.03 || this.impactEnvelope > 0.16) {
      ctx.save();
      ctx.globalAlpha = 0.2 + heartDrive * 0.45;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1, coreLineWidth * 0.35);
      this.drawPreciseHeart(ctx, cx, cy, size * (0.92 + heartDrive * 0.08));
      ctx.stroke();
      ctx.restore();
    }

    if (dashWidth > 0 && heartDrive > 0.06) {
      const orbitGap = 12 + heartDrive * 46;
      const dashAlpha = 0.25 + heartDrive * 0.5;

      ctx.save();
      ctx.globalAlpha = dashAlpha;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = dashWidth * (1 + heartDrive * 0.6);
      ctx.setLineDash([40, 56, 24, 72]);
      ctx.lineDashOffset = -(this.clockSec * (120 + heartDrive * 110) + smoothEnergy * 60);

      if (glowIntensity > 0) {
        ctx.shadowBlur = 14 * glowIntensity * (0.7 + heartDrive * 0.5);
        ctx.shadowColor = accentColor;
      }

      this.drawPreciseHeart(ctx, cx, cy, size + orbitGap);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function gaussianPulse(phase: number, center: number, width: number): number {
  const distance = Math.abs(phase - center);
  const sigma = Math.max(1e-4, width);
  const x = distance / sigma;
  return Math.exp(-0.5 * x * x);
}

function heartbeatEnvelope(phase: number): number {
  const lub = gaussianPulse(phase, 0.08, 0.045);
  const dub = gaussianPulse(phase, 0.23, 0.055);
  const relax = gaussianPulse(phase, 0.42, 0.1);

  return clamp01(lub + dub * 0.72 - relax * 0.2);
}

function cubicPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;

  return {
    x:
      mt * mt * mt * p0.x +
      3 * mt * mt * t * p1.x +
      3 * mt * t * t * p2.x +
      t * t * t * p3.x,
    y:
      mt * mt * mt * p0.y +
      3 * mt * mt * t * p1.y +
      3 * mt * t * t * p2.y +
      t * t * t * p3.y,
  };
}

function sampleSpectrum(spectrum: Float32Array, turn: number): number {
  if (!spectrum.length) return 0;

  const scaled = clamp01(turn) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;

  return clamp01((spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac);
}

function dimHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');

  if (clean.length !== 6) return hex;

  const r = Math.round(parseInt(clean.substring(0, 2), 16) * factor);
  const g = Math.round(parseInt(clean.substring(2, 4), 16) * factor);
  const b = Math.round(parseInt(clean.substring(4, 6), 16) * factor);

  return `rgb(${r},${g},${b})`;
}

function sampleSpectrumWithFloorCut(
  spectrum: Float32Array,
  turn: number,
  floorCut: number,
): number {
  if (!spectrum.length) return 0;

  const cut = clamp01(floorCut);
  const safeTurn = clamp01(turn);

  const startIndex = Math.floor(spectrum.length * cut);
  const availableLength = Math.max(1, spectrum.length - startIndex);

  const scaled = startIndex + safeTurn * Math.max(0, availableLength - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;

  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}

function interpolatePaletteColor(palette: string[], t: number): string {
  if (palette.length === 0) return '#ffffff';
  if (palette.length === 1) return palette[0];

  const scaled = clamp01(t) * (palette.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;

  const c1 = hexToRgb(palette[Math.min(idx, palette.length - 1)]);
  const c2 = hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);

  const r = Math.round(c1.r + (c2.r - c1.r) * frac);
  const g = Math.round(c1.g + (c2.g - c1.g) * frac);
  const b = Math.round(c1.b + (c2.b - c1.b) * frac);

  return `rgb(${r},${g},${b})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');

  return {
    r: parseInt(clean.substring(0, 2), 16),
    g: parseInt(clean.substring(2, 4), 16),
    b: parseInt(clean.substring(4, 6), 16),
  };
}

function dimColor(color: string, factor: number): string {
  const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);

  if (!m) return color;

  return `rgb(${Math.round(+m[1] * factor)},${Math.round(+m[2] * factor)},${Math.round(+m[3] * factor)})`;
}

export const heartPulseDefinition = {
  ctor: HeartPulseEffect,
  icon: '♥',
  label: { en: 'Heart Pulse', ru: 'Пульс сердца' },
  audioBias: { bassBoost: 1.6, trebleBoost: 0.25, speed: 1.0 },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина сердца' },
      default: 6,
      min: 1,
      max: 100,
      step: 1,
    },
    dashWidth: {
      type: 'number',
      label: { en: 'Dash Width', ru: 'Толщина внешней линии' },
      default: 2,
      min: 0,
      max: 100,
      step: 1,
    },
    glowIntensity: {
      type: 'number',
      label: { en: 'Glow Strength', ru: 'Сила свечения' },
      default: 1,
      min: 0,
      max: 10,
      step: 0.1,
    },
    minSize: {
      type: 'number',
      label: { en: 'Minimum Size', ru: 'Минимальный размер' },
      default: 100,
      min: 0,
      max: 1000,
      step: 1,
    },
    spectrumFloorCut: {
      type: 'number',
      label: { en: 'Spectrum floor cut', ru: 'Подрезка низа спектра' },
      default: 0.5,
      min: 0,
      max: 0.9,
      step: 0.05,
    },
    spectrumPower: {
      type: 'number',
      label: { en: 'Spectrum Contrast', ru: 'Контраст спектра' },
      default: 2.2,
      min: 1,
      max: 4,
      step: 0.1,
    }
  },
} satisfies EffectDefinition;