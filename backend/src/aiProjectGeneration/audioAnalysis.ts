import { analyzeAudio, decodeAudioFile } from '../render/analyzer.js';
import { DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';
import type { AudioData } from '@shared/audioData.js';

const ANALYSIS_FPS = 30;
const CURVE_STEP_SEC = 0.5;

export interface TrackAnalysis {
  version: 1;
  durationSec: number;
  global: {
    bpm: number;
    bpmConfidence: number;
    energy: number;
    brightness: number;
    density: number;
    aggressiveness: number;
    calmness: number;
    tonalness: number;
  };
  timeline: {
    beats: number[];
    downbeats: number[];
    sections: Array<{ start: number; end: number; label: string; confidence: number }>;
    events: Array<{ time: number; type: 'impact' | 'section_change'; strength: number }>;
  };
  curves: {
    resolutionSec: number;
    energy: number[];
    brightness: number[];
    novelty: number[];
  };
  quality: {
    overallConfidence: number;
    warnings: string[];
  };
}

export async function analyzeTrackForProjectGeneration(audioPath: string): Promise<TrackAnalysis> {
  const decoded = await decodeAudioFile(audioPath);
  const frames = analyzeAudio(decoded.pcm, decoded.sampleRate, ANALYSIS_FPS, DEFAULT_BEAT_MIN_LEVEL);
  return summarizeFrames(frames, decoded.duration);
}

function summarizeFrames(frames: AudioData[], durationSec: number): TrackAnalysis {
  const warnings: string[] = [];
  if (frames.length === 0 || durationSec <= 0) {
    warnings.push('Audio analysis produced no frames.');
  }

  const beats = collectBeats(frames);
  const bpm = median(frames.map((f) => f.bpm).filter((v) => v > 0)) || estimateBpmFromBeats(beats);
  const downbeats = estimateDownbeats(beats);
  const energy = average(frames.map((f) => f.energySmoothed || f.energy));
  const brightness = average(frames.map((f) => f.spectralCentroid));
  const density = average(frames.map((f) => Math.max(f.transientRate, f.onsetStrength)));
  const aggressiveness = clamp01(energy * 0.42 + density * 0.38 + average(frames.map((f) => f.feltImpact)) * 0.2);
  const tonalness = clamp01(average(frames.map((f) => f.tonalRatio)));
  const calmness = clamp01(1 - aggressiveness * 0.75 - density * 0.25);
  const curves = buildCurves(frames, durationSec);
  const events = collectEvents(frames, durationSec);
  const sections = buildSections(durationSec, events, curves.energy);

  if (beats.length < Math.max(4, durationSec / 10)) warnings.push('Beat detection confidence is low.');
  if (sections.length <= 1 && durationSec > 45) warnings.push('Section detection found few structural changes.');

  const bpmConfidence = clamp01(average(frames.map((f) => f.beatConfidence)) || (beats.length > 8 ? 0.55 : 0.25));
  const overallConfidence = clamp01(
    bpmConfidence * 0.42 +
    (sections.length > 1 ? 0.28 : 0.12) +
    Math.min(0.3, frames.length / Math.max(1, durationSec * ANALYSIS_FPS) * 0.3),
  );

  return {
    version: 1,
    durationSec: round(durationSec, 2),
    global: {
      bpm: round(bpm, 2),
      bpmConfidence: round(bpmConfidence, 3),
      energy: round(energy, 3),
      brightness: round(brightness, 3),
      density: round(density, 3),
      aggressiveness: round(aggressiveness, 3),
      calmness: round(calmness, 3),
      tonalness: round(tonalness, 3),
    },
    timeline: {
      beats: beats.slice(0, 800).map((v) => round(v, 3)),
      downbeats: downbeats.slice(0, 220).map((v) => round(v, 3)),
      sections,
      events,
    },
    curves,
    quality: {
      overallConfidence: round(overallConfidence, 3),
      warnings,
    },
  };
}

function collectBeats(frames: AudioData[]): number[] {
  const beats: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f?.isBeat || f?.feltHit) {
      const time = i / ANALYSIS_FPS;
      if (beats.length === 0 || time - beats[beats.length - 1] > 0.18) {
        beats.push(time);
      }
    }
  }
  return beats;
}

function estimateBpmFromBeats(beats: number[]): number {
  if (beats.length < 3) return 0;
  const intervals: number[] = [];
  for (let i = 1; i < beats.length; i++) {
    const delta = beats[i] - beats[i - 1];
    if (delta >= 0.25 && delta <= 2) intervals.push(delta);
  }
  const interval = median(intervals);
  return interval > 0 ? 60 / interval : 0;
}

function estimateDownbeats(beats: number[]): number[] {
  if (beats.length === 0) return [];
  return beats.filter((_, index) => index % 4 === 0);
}

function buildCurves(frames: AudioData[], durationSec: number): TrackAnalysis['curves'] {
  const count = Math.max(1, Math.ceil(durationSec / CURVE_STEP_SEC));
  const energy: number[] = [];
  const brightness: number[] = [];
  const novelty: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * CURVE_STEP_SEC * ANALYSIS_FPS);
    const end = Math.min(frames.length, Math.floor((i + 1) * CURVE_STEP_SEC * ANALYSIS_FPS));
    const slice = frames.slice(start, end);
    energy.push(round(average(slice.map((f) => f.energySmoothed || f.energy)), 3));
    brightness.push(round(average(slice.map((f) => f.spectralCentroid)), 3));
    novelty.push(round(Math.max(...slice.map((f) => f.novelty || f.feltImpact || 0), 0), 3));
  }
  return { resolutionSec: CURVE_STEP_SEC, energy, brightness, novelty };
}

function collectEvents(frames: AudioData[], durationSec: number): TrackAnalysis['timeline']['events'] {
  const events: TrackAnalysis['timeline']['events'] = [];
  let lastImpact = -Infinity;
  let lastSection = -Infinity;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const time = i / ANALYSIS_FPS;
    if (f.feltHitStrength > 0.64 && time - lastImpact > 1.4) {
      events.push({ time: round(time, 3), type: 'impact', strength: round(f.feltHitStrength, 3) });
      lastImpact = time;
    }
    if (f.novelty > 0.62 && time > 6 && durationSec - time > 6 && time - lastSection > 8) {
      events.push({ time: round(time, 3), type: 'section_change', strength: round(f.novelty, 3) });
      lastSection = time;
    }
  }
  return events.sort((a, b) => a.time - b.time).slice(0, 80);
}

function buildSections(
  durationSec: number,
  events: TrackAnalysis['timeline']['events'],
  energyCurve: number[],
): TrackAnalysis['timeline']['sections'] {
  const boundaries = [
    0,
    ...events
      .filter((e) => e.type === 'section_change')
      .map((e) => e.time)
      .filter((time) => time > 6 && durationSec - time > 6),
    durationSec,
  ];
  if (boundaries.length <= 2 && durationSec > 45) {
    const approx = Math.max(16, Math.min(32, durationSec / 4));
    for (let time = approx; time < durationSec - 8; time += approx) boundaries.splice(boundaries.length - 1, 0, time);
  }

  const unique = Array.from(new Set(boundaries.map((v) => round(v, 2)))).sort((a, b) => a - b);
  const sections: TrackAnalysis['timeline']['sections'] = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const start = unique[i];
    const end = unique[i + 1];
    if (end - start < 2) continue;
    sections.push({
      start: round(start, 2),
      end: round(end, 2),
      label: labelSection(i, unique.length - 2, start, end, durationSec, energyCurve),
      confidence: events.some((e) => e.type === 'section_change' && Math.abs(e.time - start) < 1) ? 0.68 : 0.44,
    });
  }
  return sections;
}

function labelSection(index: number, lastIndex: number, start: number, end: number, durationSec: number, energyCurve: number[]): string {
  if (index === 0) return 'intro';
  if (index === lastIndex) return 'outro';
  const sectionEnergy = averageCurveRange(energyCurve, start, end);
  const globalEnergy = average(energyCurve);
  if (sectionEnergy > globalEnergy + 0.12) return index % 2 === 0 ? 'chorus' : 'drop';
  if (sectionEnergy < globalEnergy - 0.1 && start > durationSec * 0.35) return 'break';
  return index % 2 === 0 ? 'verse' : 'build';
}

function averageCurveRange(values: number[], start: number, end: number): number {
  const a = Math.max(0, Math.floor(start / CURVE_STEP_SEC));
  const b = Math.max(a + 1, Math.min(values.length, Math.ceil(end / CURVE_STEP_SEC)));
  return average(values.slice(a, b));
}

function average(values: number[]): number {
  const filtered = values.filter(Number.isFinite);
  if (filtered.length === 0) return 0;
  return filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
}

function median(values: number[]): number {
  const filtered = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (filtered.length === 0) return 0;
  const mid = Math.floor(filtered.length / 2);
  return filtered.length % 2 === 0 ? (filtered[mid - 1] + filtered[mid]) / 2 : filtered[mid];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}
