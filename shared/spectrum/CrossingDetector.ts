import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const OCTAVE_BANDS = 30;
const BAR_HEIGHT_SCALE = 0.9;
const BAR_GAP_RATIO = 0.25;
const BAR_DENSITY = 10;

/**
 * Test spectrum that detects when the audio level in a configurable frequency
 * range (bounded by two green vertical lines) crosses above a configurable
 * threshold (red horizontal line).
 *
 * Detection is edge-triggered with hysteresis — fires once per rising edge,
 * like an IntersectionObserver. The canvas flashes green for `holdFrames`
 * frames after each trigger.
 */
export class CrossingDetector extends BaseSpectrumRenderer {
  readonly name = 'Crossing Detector';

  private prevAbove = false;
  private holdCounter = 0;

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    _palette: string[],
    params: SpectrumParams = {},
  ): void {
    const leftBound  = typeof params.leftBound  === 'number' ? Math.max(0, Math.min(0.99, params.leftBound))  : 0.0;
    const rightBound = typeof params.rightBound === 'number' ? Math.max(leftBound + 0.01, Math.min(1, params.rightBound)) : 0.3;
    const threshold  = typeof params.threshold  === 'number' ? Math.max(0.01, Math.min(1, params.threshold))  : 0.5;
    const hysteresis = typeof params.hysteresis === 'number' ? Math.max(0, Math.min(0.3,  params.hysteresis)) : 0.05;
    const holdFrames = typeof params.holdFrames === 'number' ? Math.max(1, Math.round(params.holdFrames)) : 6;

    const bands = data.octaveBands;

    // ── Crossing detection (edge-triggered with hysteresis) ──────────────────
    const leftIdx  = Math.floor(leftBound  * OCTAVE_BANDS);
    const rightIdx = Math.min(OCTAVE_BANDS - 1, Math.ceil(rightBound * OCTAVE_BANDS));
    let maxInZone = 0;
    for (let i = leftIdx; i <= rightIdx; i++) {
      if (bands[i] > maxInZone) maxInZone = bands[i];
    }

    // Hysteresis: once above, stay above until signal drops below (threshold - hysteresis)
    const exitThreshold = threshold - hysteresis;
    const isAbove = this.prevAbove
      ? maxInZone > exitThreshold
      : maxInZone > threshold;
    const crossed = isAbove && !this.prevAbove;
    this.prevAbove = isAbove;
    if (crossed) this.holdCounter = holdFrames;
    else if (this.holdCounter > 0) this.holdCounter--;
    const active = this.holdCounter > 0;

    // ── Draw spectrum bars ───────────────────────────────────────────────────
    const barCount = Math.max(10, Math.min(512, Math.round(width / BAR_DENSITY)));
    const totalWidth = width / barCount;
    const barWidth = totalWidth * (1 - BAR_GAP_RATIO);
    const gap = totalWidth * BAR_GAP_RATIO;

    for (let i = 0; i < barCount; i++) {
      const freqPos = (i / barCount) * bands.length;
      const idx0 = Math.min(Math.floor(freqPos), bands.length - 1);
      const idx1 = Math.min(idx0 + 1, bands.length - 1);
      const frac = freqPos - Math.floor(freqPos);
      const value = Math.min(1, Math.max(0, bands[idx0] * (1 - frac) + bands[idx1] * frac));
      if (value <= 0) continue;

      const barPos = i / barCount;
      const inZone = barPos >= leftBound && barPos <= rightBound;
      const x = i * totalWidth + gap / 2;
      const barHeight = value * height * BAR_HEIGHT_SCALE;
      const y = height - barHeight;

      ctx.globalAlpha = inZone ? 1.0 : 0.25;
      ctx.fillStyle = inZone ? (isAbove ? '#ff4444' : '#cc44cc') : '#666688';
      ctx.fillRect(x, y, barWidth, barHeight);
    }
    ctx.globalAlpha = 1.0;

    // ── Green flash on trigger ───────────────────────────────────────────────
    if (active) {
      const alpha = (this.holdCounter / holdFrames) * 0.55;
      ctx.fillStyle = `rgba(0, 255, 80, ${alpha})`;
      ctx.fillRect(0, 0, width, height);
    }

    // ── Zone markers: two green vertical lines ───────────────────────────────
    const leftX  = leftBound  * width;
    const rightX = rightBound * width;
    ctx.strokeStyle = '#00ff44';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(leftX, 0);
    ctx.lineTo(leftX, height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightX, 0);
    ctx.lineTo(rightX, height);
    ctx.stroke();
    ctx.setLineDash([]);

    // ── Threshold line: red horizontal ───────────────────────────────────────
    const thresholdY = height - threshold * height * BAR_HEIGHT_SCALE;
    ctx.strokeStyle = isAbove ? '#ff2222' : '#ff0000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftX, thresholdY);
    ctx.lineTo(rightX, thresholdY);
    ctx.stroke();

    // Threshold label
    ctx.fillStyle = '#ff4444';
    ctx.font = `${Math.round(height * 0.035)}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`thr: ${threshold.toFixed(2)}`, leftX + 4, thresholdY - 2);

    // Zone level indicator
    ctx.fillStyle = isAbove ? '#00ff44' : '#44cc88';
    ctx.textAlign = 'right';
    ctx.fillText(`lvl: ${maxInZone.toFixed(2)}`, rightX - 4, thresholdY - 2);
  }
}

export const crossingDetectorDefinition = {
  ctor: CrossingDetector,
  icon: '⚡',
  label: { en: 'Crossing Detector', ru: 'Детектор пересечения' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.6, speed: 1.0 },
  spectrumCommonDefaults: { floorCut: 0.5, power: 2.2, amplitude: 1 },
  params: {
    leftBound: {
      type: 'number' as const,
      label: { en: 'Left bound (0-1)', ru: 'Левая граница (0-1)' },
      default: 0.0,
      min: 0,
      max: 0.99,
      step: 0.01,
    },
    rightBound: {
      type: 'number' as const,
      label: { en: 'Right bound (0-1)', ru: 'Правая граница (0-1)' },
      default: 0.3,
      min: 0.01,
      max: 1.0,
      step: 0.01,
    },
    threshold: {
      type: 'number' as const,
      label: { en: 'Threshold (0-1)', ru: 'Порог (0-1)' },
      default: 0.5,
      min: 0.01,
      max: 1.0,
      step: 0.01,
    },
    hysteresis: {
      type: 'number' as const,
      label: { en: 'Hysteresis', ru: 'Гистерезис' },
      default: 0.05,
      min: 0,
      max: 0.3,
      step: 0.01,
    },
    holdFrames: {
      type: 'number' as const,
      label: { en: 'Flash hold (frames)', ru: 'Удержание вспышки (кадры)' },
      default: 6,
      min: 1,
      max: 60,
      step: 1,
    },
  },
} satisfies SpectrumDefinition;
