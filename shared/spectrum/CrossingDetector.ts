import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { DEFAULT_CROSSING_CONFIG } from '../audioDefaults.js';

const OCTAVE_BANDS = 30;
const BAR_HEIGHT_SCALE = 0.9;
const BAR_GAP_RATIO = 0.25;
const BAR_DENSITY = 10;

/**
 * Visualizer for the project-level crossing detector.
 * Shows rawOctaveBands (sensitivity=1, no smoothing) so the threshold line
 * sits in the same unit space as the detection logic.
 *
 * Zone bounds and threshold come from AudioData (project Audio Settings),
 * so the visual markers always match the actual detection config.
 */
export class CrossingDetector extends BaseSpectrumRenderer {
  readonly name = 'Crossing Detector';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    _palette: string[],
    params: SpectrumParams = {},
  ): void {
    const leftBound  = typeof params.__crossingFreqMin  === 'number' ? params.__crossingFreqMin  : DEFAULT_CROSSING_CONFIG.freqMin;
    const rightBound = typeof params.__crossingFreqMax  === 'number' ? params.__crossingFreqMax  : DEFAULT_CROSSING_CONFIG.freqMax;
    const threshold  = typeof params.__crossingThreshold === 'number' ? params.__crossingThreshold : DEFAULT_CROSSING_CONFIG.threshold;

    const detectorIdx = typeof params.__crossingDetectorIndex === 'number' ? params.__crossingDetectorIndex : 0;
    const bands = data.rawOctaveBands;
    const { active, level } = data.crossings[detectorIdx] ?? { active: false, level: 0, levelSmoothed: 0 };

    // Determine if currently above threshold in the configured zone (for bar coloring)
    const leftIdx  = Math.floor(leftBound  * OCTAVE_BANDS);
    const rightIdx = Math.min(OCTAVE_BANDS - 1, Math.ceil(rightBound * OCTAVE_BANDS));
    let maxInZone = 0;
    for (let i = leftIdx; i <= rightIdx; i++) {
      if (bands[i] > maxInZone) maxInZone = bands[i];
    }
    const isAbove = maxInZone > threshold;

    // ── Draw spectrum bars (raw, sensitivity=1) ──────────────────────────────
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

    // ── Green flash driven by project-level crossingActive ───────────────────
    if (active) {
      ctx.fillStyle = 'rgba(0, 255, 80, 0.45)';
      ctx.fillRect(0, 0, width, height);
    }

    // ── Zone markers: two green vertical lines ───────────────────────────────
    const leftX  = leftBound  * width;
    const rightX = rightBound * width;
    ctx.strokeStyle = '#00ff44';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(leftX, 0);  ctx.lineTo(leftX,  height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rightX, 0); ctx.lineTo(rightX, height); ctx.stroke();
    ctx.setLineDash([]);

    // ── Threshold line: red horizontal ───────────────────────────────────────
    const thresholdY = height - threshold * height * BAR_HEIGHT_SCALE;
    ctx.strokeStyle = isAbove ? '#ff2222' : '#ff0000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftX, thresholdY);
    ctx.lineTo(rightX, thresholdY);
    ctx.stroke();

    const fontSize = Math.round(height * 0.035);
    ctx.font = `${fontSize}px monospace`;
    ctx.fillStyle = '#ff4444';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`thr: ${threshold.toFixed(2)}`, leftX + 4, thresholdY - 2);

    ctx.fillStyle = isAbove ? '#00ff44' : '#44cc88';
    ctx.textAlign = 'right';
    ctx.fillText(`lvl: ${level.toFixed(2)}`, rightX - 4, thresholdY - 2);
  }
}

export const crossingDetectorDefinition = {
  ctor: CrossingDetector,
  icon: '⚡',
  label: { en: 'Crossing Detector', ru: 'Детектор пересечения' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.6, speed: 1.0 },
  spectrumCommonDefaults: { floorCut: 0, power: 1, amplitude: 1 },
  params: {},
} satisfies SpectrumDefinition;
