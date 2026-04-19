import Meyda from 'meyda';
import type { AudioAnalysisTimeline } from '@shared/audioTimelineAnalysis.js';

const BUFFER_SIZE = 2048;
const HOP_SIZE = 1024;
const MIN_BINS = 120;
const MAX_BINS = 1800;
const BINS_PER_SECOND = 12;

type RawFrame = {
  timeSec: number;
  rms: number;
  spectralFlux: number;
  spectralCentroid: number;
  spectralFlatness: number;
  zcr: number;
};

type MeydaFluxFeatures = {
  rms?: number;
  spectralCentroid?: number;
  spectralFlatness?: number;
  zcr?: number;
  amplitudeSpectrum?: Float32Array;
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q)));
  return sorted[index] ?? 0;
}

function normalizeDynamic(values: number[]): number[] {
  const scale = quantile(values, 0.95);
  if (!(scale > 0)) return values.map(() => 0);
  return values.map((value) => clamp01(value / scale));
}

function average(sum: number, count: number): number {
  return count > 0 ? sum / count : 0;
}

function computeSpectralFlux(
  spectrum: Float32Array | undefined,
  previousSpectrum: Float32Array | undefined,
): number {
  if (!spectrum || spectrum.length === 0 || !previousSpectrum || previousSpectrum.length !== spectrum.length) {
    return 0;
  }

  let flux = 0;
  for (let i = 0; i < spectrum.length; i++) {
    const delta = spectrum[i]! - previousSpectrum[i]!;
    if (delta > 0) flux += delta;
  }
  return flux / spectrum.length;
}

function binIndexForTime(timeSec: number, durationSec: number, binCount: number): number {
  if (!(durationSec > 0) || binCount <= 1) return 0;
  return Math.max(0, Math.min(binCount - 1, Math.floor((timeSec / durationSec) * binCount)));
}

function extractFrames(pcm: Float32Array, sampleRate: number): RawFrame[] {
  Meyda.bufferSize = BUFFER_SIZE;
  Meyda.sampleRate = sampleRate;
  Meyda.windowingFunction = 'hanning';

  const frames: RawFrame[] = [];
  let previousSpectrum: Float32Array | undefined;

  for (let start = 0; start + BUFFER_SIZE <= pcm.length; start += HOP_SIZE) {
    const signal = pcm.subarray(start, start + BUFFER_SIZE);
    const features = Meyda.extract(
      ['rms', 'spectralCentroid', 'spectralFlatness', 'zcr', 'amplitudeSpectrum'],
      signal,
    ) as MeydaFluxFeatures | null;
    if (!features) continue;

    const timeSec = (start + BUFFER_SIZE * 0.5) / sampleRate;
    const spectrum = features.amplitudeSpectrum;
    frames.push({
      timeSec,
      rms: Math.max(0, Number(features.rms ?? 0)),
      spectralFlux: Math.max(0, computeSpectralFlux(spectrum, previousSpectrum)),
      spectralCentroid: clamp01(Number(features.spectralCentroid ?? 0) / (sampleRate * 0.5)),
      spectralFlatness: clamp01(Number(features.spectralFlatness ?? 0)),
      zcr: clamp01(Number(features.zcr ?? 0) / (BUFFER_SIZE * 0.5)),
    });
    previousSpectrum = spectrum ? new Float32Array(spectrum) : undefined;
  }

  if (frames.length > 0) return frames;

  const padded = new Float32Array(BUFFER_SIZE);
  padded.set(pcm.subarray(0, Math.min(pcm.length, BUFFER_SIZE)));
  const features = Meyda.extract(
    ['rms', 'spectralCentroid', 'spectralFlatness', 'zcr'],
    padded,
  ) as MeydaFluxFeatures | null;
  if (!features) return [];

  return [{
    timeSec: 0,
    rms: Math.max(0, Number(features.rms ?? 0)),
    spectralFlux: 0,
    spectralCentroid: clamp01(Number(features.spectralCentroid ?? 0) / (sampleRate * 0.5)),
    spectralFlatness: clamp01(Number(features.spectralFlatness ?? 0)),
    zcr: clamp01(Number(features.zcr ?? 0) / (BUFFER_SIZE * 0.5)),
  }];
}

export function analyzeTimelineWithMeyda(
  pcm: Float32Array,
  sampleRate: number,
): AudioAnalysisTimeline {
  const durationSec = sampleRate > 0 ? pcm.length / sampleRate : 0;
  const frames = extractFrames(pcm, sampleRate);
  const rawBinCount = Math.round(durationSec * BINS_PER_SECOND);
  const binCount = Math.max(MIN_BINS, Math.min(MAX_BINS, rawBinCount || MIN_BINS));

  const rmsSum = new Array<number>(binCount).fill(0);
  const fluxSum = new Array<number>(binCount).fill(0);
  const centroidSum = new Array<number>(binCount).fill(0);
  const flatnessSum = new Array<number>(binCount).fill(0);
  const zcrSum = new Array<number>(binCount).fill(0);
  const counts = new Array<number>(binCount).fill(0);

  for (const frame of frames) {
    const index = binIndexForTime(frame.timeSec, durationSec, binCount);
    rmsSum[index] += frame.rms;
    fluxSum[index] += frame.spectralFlux;
    centroidSum[index] += frame.spectralCentroid;
    flatnessSum[index] += frame.spectralFlatness;
    zcrSum[index] += frame.zcr;
    counts[index] += 1;
  }

  const rms = rmsSum.map((sum, index) => average(sum, counts[index] ?? 0));
  const spectralFlux = fluxSum.map((sum, index) => average(sum, counts[index] ?? 0));
  const spectralCentroid = centroidSum.map((sum, index) => clamp01(average(sum, counts[index] ?? 0)));
  const spectralFlatness = flatnessSum.map((sum, index) => clamp01(average(sum, counts[index] ?? 0)));
  const zcr = zcrSum.map((sum, index) => clamp01(average(sum, counts[index] ?? 0)));

  return {
    version: 1,
    library: 'meyda',
    generatedAt: Date.now(),
    durationSec,
    sampleRate,
    frameCount: binCount,
    resolutionSec: binCount > 0 ? durationSec / binCount : 0,
    features: {
      rms: normalizeDynamic(rms),
      spectralFlux: normalizeDynamic(spectralFlux),
      spectralCentroid,
      spectralFlatness,
      zcr,
    },
  };
}
