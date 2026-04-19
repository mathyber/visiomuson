import { createRequire } from 'node:module';
import type { EssentiaAudioAnalysisTimeline } from '@shared/audioTimelineAnalysis.js';

type EssentiaPackage = {
  Essentia: new (wasm: unknown) => EssentiaInstance;
  EssentiaWASM: unknown;
};

type EssentiaInstance = {
  version?: string;
  arrayToVector(inputArray: Float32Array): unknown;
  vectorToArray(inputVector: unknown): Float32Array;
  LowLevelSpectralExtractor(signal: unknown, frameSize?: number, hopSize?: number, sampleRate?: number): Record<string, unknown>;
};

const require = createRequire(import.meta.url);
const essentiaPkg = require('essentia.js') as EssentiaPackage;

const FRAME_SIZE = 2048;
const HOP_SIZE = 1024;

let essentiaInstance: EssentiaInstance | null = null;

function getEssentia(): EssentiaInstance {
  if (!essentiaInstance) {
    essentiaInstance = new essentiaPkg.Essentia(essentiaPkg.EssentiaWASM);
  }
  return essentiaInstance;
}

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
  const peak = quantile(values, 0.95);
  if (!(peak > 0)) return values.map(() => 0);
  return values.map((value) => clamp01(value / peak));
}

function vectorFeature(instance: EssentiaInstance, value: unknown): number[] {
  if (!value) return [];
  const array = instance.vectorToArray(value);
  return Array.from(array, (item) => Number(item ?? 0));
}

export function analyzeTimelineWithEssentia(
  pcm: Float32Array,
  sampleRate: number,
): EssentiaAudioAnalysisTimeline {
  const essentia = getEssentia();
  const signal = essentia.arrayToVector(pcm);
  const low = essentia.LowLevelSpectralExtractor(signal, FRAME_SIZE, HOP_SIZE, sampleRate);

  const spectralRmsRaw = vectorFeature(essentia, low.spectral_rms);
  const spectralFluxRaw = vectorFeature(essentia, low.spectral_flux);
  const spectralRolloffRaw = vectorFeature(essentia, low.spectral_rolloff);
  const pitchRaw = vectorFeature(essentia, low.pitch);
  const zcrRaw = vectorFeature(essentia, low.zerocrossingrate);

  const frameCount = spectralRmsRaw.length;
  const durationSec = sampleRate > 0 ? pcm.length / sampleRate : 0;

  return {
    version: 1,
    library: 'essentia',
    generatedAt: Date.now(),
    durationSec,
    sampleRate,
    frameCount,
    resolutionSec: frameCount > 0 ? durationSec / frameCount : 0,
    features: {
      spectralRms: normalizeDynamic(spectralRmsRaw),
      spectralFlux: normalizeDynamic(spectralFluxRaw),
      spectralRolloff: spectralRolloffRaw.map((value) => clamp01(value / (sampleRate * 0.5))),
      pitch: normalizeDynamic(pitchRaw),
      zcr: normalizeDynamic(zcrRaw),
    },
  };
}
