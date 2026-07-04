import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from './audioAnalysis.js';
import type { AudioStructureMarker } from './audioStructureFrame.js';

export type { AudioStructureMarker } from './audioStructureFrame.js';
export { computeStructureFrame, type StructureFrameFields } from './audioStructureFrame.js';

/** Virtual frame rate for the one-time structural pass. Lower than live/export FPS on purpose —
 * riser/drop/section boundaries are second-scale phenomena, not frame-accurate ones, and this keeps
 * the one-time analysis (two FFTs per virtual frame) from becoming a multi-second load-time stall. */
const STRUCTURE_FPS = 10;

const SECTION_MIN_GAP_S = 8;
const SECTION_NOVELTY_THRESHOLD = 0.35;

const RISER_WINDOW_S = 4;
const RISER_RISE_THRESHOLD = 0.25;
const RISER_MIN_GAP_S = 6;

const DROP_WINDOW_S = 0.5;
const DROP_RISE_THRESHOLD = 0.3;
const DROP_MIN_GAP_S = 3;

/**
 * One-time whole-track analysis, run once when a file is loaded (not per render frame).
 * Reuses `analyzeFrameFromSamples` — same math as the live/export per-frame analyzer, just
 * driven across the entire buffer up front instead of in real time.
 */
export function analyzeAudioStructure(samples: Float32Array, sampleRate: number): AudioStructureMarker[] {
  if (samples.length === 0 || sampleRate <= 0) return [];

  const state = createAnalyzerState();
  const scratch = new Float32Array(FFT_SIZE);
  const totalFrames = Math.max(0, Math.floor((samples.length / sampleRate) * STRUCTURE_FPS));

  const energyTrack = new Float32Array(totalFrames);
  const noveltyTrack = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i++) {
    const endSample = Math.round((i / STRUCTURE_FPS) * sampleRate);
    const start = endSample - FFT_SIZE;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      scratch[k] = idx >= 0 && idx < samples.length ? samples[idx] : 0;
    }
    const frame = analyzeFrameFromSamples(scratch, sampleRate, STRUCTURE_FPS, 1, 0, state);
    energyTrack[i] = frame.energySmoothed;
    noveltyTrack[i] = frame.novelty;
  }

  const markers: AudioStructureMarker[] = [];

  // ── Sections: peak-pick local maxima of the novelty curve ──────────────────
  const sectionMinGapFrames = Math.round(SECTION_MIN_GAP_S * STRUCTURE_FPS);
  let lastSectionFrame = -Infinity;
  for (let i = 1; i < totalFrames - 1; i++) {
    const v = noveltyTrack[i];
    if (v < SECTION_NOVELTY_THRESHOLD) continue;
    if (v < noveltyTrack[i - 1] || v < noveltyTrack[i + 1]) continue;
    if (i - lastSectionFrame < sectionMinGapFrames) continue;
    markers.push({ timeS: i / STRUCTURE_FPS, kind: 'section', strength: Math.min(1, v) });
    lastSectionFrame = i;
  }

  // ── Risers: sustained energy rise over a multi-second window ───────────────
  const riserWindowFrames = Math.max(1, Math.round(RISER_WINDOW_S * STRUCTURE_FPS));
  const riserMinGapFrames = Math.round(RISER_MIN_GAP_S * STRUCTURE_FPS);
  let lastRiserFrame = -Infinity;
  for (let i = riserWindowFrames; i < totalFrames; i++) {
    const rise = energyTrack[i] - energyTrack[i - riserWindowFrames];
    if (rise < RISER_RISE_THRESHOLD) continue;
    const startFrame = i - riserWindowFrames;
    if (startFrame - lastRiserFrame < riserMinGapFrames) continue;
    markers.push({ timeS: startFrame / STRUCTURE_FPS, kind: 'riserStart', strength: Math.min(1, rise) });
    lastRiserFrame = startFrame;
  }

  // ── Drops: sharp energy jump over a short window ────────────────────────────
  const dropWindowFrames = Math.max(1, Math.round(DROP_WINDOW_S * STRUCTURE_FPS));
  const dropMinGapFrames = Math.round(DROP_MIN_GAP_S * STRUCTURE_FPS);
  let lastDropFrame = -Infinity;
  for (let i = dropWindowFrames; i < totalFrames; i++) {
    const rise = energyTrack[i] - energyTrack[i - dropWindowFrames];
    if (rise < DROP_RISE_THRESHOLD) continue;
    if (i - lastDropFrame < dropMinGapFrames) continue;
    markers.push({ timeS: i / STRUCTURE_FPS, kind: 'drop', strength: Math.min(1, rise) });
    lastDropFrame = i;
  }

  markers.sort((a, b) => a.timeS - b.timeS);
  return markers;
}
