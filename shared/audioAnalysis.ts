import type { AudioData } from './audioData.js';

export const FFT_SIZE = 8192;  // 4x больше = намного лучше качество спектра как в audioMotion
export const BINS = FFT_SIZE / 2;
const AUTOCORR_FFT_SIZE = FFT_SIZE * 2;

const BEAT_HISTORY = 43;
const BEAT_THRESHOLD = 1.3;
const BEAT_MIN_HISTORY_FRAMES = 8;
const MIN_BEAT_GAP_MS = 250;
const KICK_FLUX_GATE = 0.2;
const DEFAULT_BEAT_MIN_LEVEL = 0.18;
const BEAT_MIN_RMS = 0.006;   // ~-44 dBFS over the analysis window
const BEAT_MIN_PEAK = 0.025;  // ~-32 dBFS transient peak
const ENERGY_SMOOTH_COEF = 0.92;
const IMPACT_FLOOR_RISE = 0.9;
const IMPACT_FLOOR_FALL = 0.985;
const IMPACT_PEAK_DECAY = 0.986;
const IMPACT_PEAK_ATTACK = 0.35;
const IMPACT_EVENT_REFRACTORY_FRAMES = 5;

const PITCH_MIN_FREQ = 50;
const PITCH_MAX_FREQ = 1000;
const PITCH_YIN_THRESHOLD = 0.12;
const PITCH_MAX_CMNDf = 0.25;

const HANN = new Float32Array(FFT_SIZE);
let HANN_SUM = 0;
for (let i = 0; i < FFT_SIZE; i++) {
  HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  HANN_SUM += HANN[i];
}

// Hann-window coherent gain correction for a single-sided spectrum.
// Non-DC bins are doubled; the DC bin is not.
const FFT_SINGLE_SIDED_NORM = 2 / HANN_SUM;
const FFT_DC_NORM = 1 / HANN_SUM;

export interface AnalyzerState {
  smoothedMag: Float32Array;
  prevSmoothedMag: Float32Array;
  prevRawMag: Float32Array;
  powerSpectrum: Float32Array;
  energyHistory: Float32Array;
  historyIndex: number;
  lastBeatTime: number;
  beatTimes: number[];
  estimatedBpm: number;
  lastBeatStrength: number;
  energySmoothed: number;
  prevEnergySmoothed: number;
  isFirstFrame: boolean;
  frameIndex: number;
  waveformGain: number;
  transientWindow: Uint8Array;
  transientIndex: number;
  transientCount: number;
  transientWindowSize: number;
  re: Float32Array;
  im: Float32Array;
  acRe: Float32Array;
  acIm: Float32Array;
  acPrefixSquares: Float64Array;
  yinDiff: Float32Array;
  yinCmndf: Float32Array;
  prevKickLevel: number;
  prevSubBassLevel: number;
  prevSnareLevel: number;
  impactFloor: number;
  impactPeak: number;
  prevRawImpact: number;
  impactCooldownFrames: number;
}

export function createAnalyzerState(): AnalyzerState {
  return {
    smoothedMag: new Float32Array(BINS),
    prevSmoothedMag: new Float32Array(BINS),
    prevRawMag: new Float32Array(BINS),
    powerSpectrum: new Float32Array(BINS),
    energyHistory: new Float32Array(BEAT_HISTORY),
    historyIndex: 0,
    lastBeatTime: -MIN_BEAT_GAP_MS,
    beatTimes: [],
    estimatedBpm: 0,
    lastBeatStrength: 0,
    energySmoothed: 0,
    prevEnergySmoothed: 0,
    isFirstFrame: true,
    frameIndex: 0,
    waveformGain: 1,
    transientWindow: new Uint8Array(60),
    transientIndex: 0,
    transientCount: 0,
    transientWindowSize: 60,
    re: new Float32Array(FFT_SIZE),
    im: new Float32Array(FFT_SIZE),
    acRe: new Float32Array(AUTOCORR_FFT_SIZE),
    acIm: new Float32Array(AUTOCORR_FFT_SIZE),
    acPrefixSquares: new Float64Array(FFT_SIZE + 1),
    yinDiff: new Float32Array(FFT_SIZE),
    yinCmndf: new Float32Array(FFT_SIZE),
    prevKickLevel: 0,
    prevSubBassLevel: 0,
    prevSnareLevel: 0,
    impactFloor: 0,
    impactPeak: 0.2,
    prevRawImpact: 0,
    impactCooldownFrames: 0,
  };
}

export function resetAnalyzerState(state: AnalyzerState): void {
  state.smoothedMag.fill(0);
  state.prevSmoothedMag.fill(0);
  state.prevRawMag.fill(0);
  state.powerSpectrum.fill(0);
  state.energyHistory.fill(0);
  state.historyIndex = 0;
  state.lastBeatTime = -MIN_BEAT_GAP_MS;
  state.beatTimes = [];
  state.estimatedBpm = 0;
  state.lastBeatStrength = 0;
  state.energySmoothed = 0;
  state.prevEnergySmoothed = 0;
  state.isFirstFrame = true;
  state.frameIndex = 0;
  state.waveformGain = 1;
  state.transientWindow.fill(0);
  state.transientIndex = 0;
  state.transientCount = 0;
  state.transientWindowSize = state.transientWindow.length;
  state.re.fill(0);
  state.im.fill(0);
  state.acRe.fill(0);
  state.acIm.fill(0);
  state.acPrefixSquares.fill(0);
  state.yinDiff.fill(0);
  state.yinCmndf.fill(0);
  state.prevKickLevel = 0;
  state.prevSubBassLevel = 0;
  state.prevSnareLevel = 0;
  state.impactFloor = 0;
  state.impactPeak = 0.2;
  state.prevRawImpact = 0;
  state.impactCooldownFrames = 0;
}

/**
 * Cooley-Tukey radix-2 in-place FFT.
 * re and im must have length that is a power of 2.
 */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;

  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angleStep = (-2 * Math.PI) / len;
    const wRe = Math.cos(angleStep);
    const wIm = Math.sin(angleStep);

    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;

      for (let k = 0; k < halfLen; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + halfLen] * curRe - im[i + k + halfLen] * curIm;
        const vIm = re[i + k + halfLen] * curIm + im[i + k + halfLen] * curRe;

        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + halfLen] = uRe - vRe;
        im[i + k + halfLen] = uIm - vIm;

        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function ifft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fft(re, im);
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= inv;
    im[i] = -im[i] * inv;
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function amplitudeToUnit(amplitude: number): number {
  const db = 20 * Math.log10(Math.max(1e-10, amplitude));
  return Math.max(0, (db + 100) / 100);
}

function rawFluxToImpactHint(flux: number, transientRate: number): number {
  return Math.max(0, flux - transientRate * 0.35);
}

function bandPowerMean(data: Float32Array, start: number, end: number): number {
  const clampedStart = Math.max(0, Math.min(start, data.length));
  const clampedEnd = Math.max(clampedStart, Math.min(end, data.length));
  if (clampedEnd <= clampedStart) return 0;

  let sum = 0;
  for (let i = clampedStart; i < clampedEnd; i++) sum += data[i];
  return sum / (clampedEnd - clampedStart);
}

function bandLevelFromPower(
  powerSpectrum: Float32Array,
  start: number,
  end: number,
  sensitivity: number,
): number {
  const meanPower = bandPowerMean(powerSpectrum, start, end);
  if (meanPower <= 0) return 0;
  return clamp01(amplitudeToUnit(Math.sqrt(meanPower)) * sensitivity);
}

/**
 * Compute 1/3-octave band spectrum (30 bands) using logarithmic frequency grouping.
 * Similar to audioMotion-analyzer's band visualization.
 * Ranges from ~20 Hz (bass) to ~20 kHz (treble).
 * Uses magnitudes (which can be smoothed or raw).
 */
function computeOctaveBands(
  magnitudes: Float32Array,  // can be smoothedMag or raw, should be normalized (0-1)
  sampleRate: number,
): Float32Array {
  const OCTAVE_BANDS = 30;  // 1/3-octave bands = more musical than discrete frequencies
  const bands = new Float32Array(OCTAVE_BANDS);
  const binHz = sampleRate / FFT_SIZE;

  // Geometric center frequencies for 1/3-octave starting from ~20 Hz to ~20 kHz
  const minFreq = 20;
  const maxFreq = 20000;
  const ratio = Math.pow(maxFreq / minFreq, 1 / (OCTAVE_BANDS - 1));

  for (let band = 0; band < OCTAVE_BANDS; band++) {
    // Center frequency of this 1/3-octave band
    const centerFreq = minFreq * Math.pow(ratio, band);
    // Edge frequencies (±1/6 octave from center)
    const lowFreq = centerFreq / Math.pow(2, 1 / 6);
    const highFreq = centerFreq * Math.pow(2, 1 / 6);

    // Convert to bin indices
    const lowBin = Math.max(0, Math.floor(lowFreq / binHz));
    const highBin = Math.min(BINS - 1, Math.ceil(highFreq / binHz));

    // Average magnitude in this band
    let sum = 0;
    let count = 0;
    for (let b = lowBin; b <= highBin; b++) {
      sum += magnitudes[b];
      count++;
    }
    bands[band] = count > 0 ? sum / count : 0;
  }

  return bands;
}

function downsampleWaveform(samples: Float32Array, out: Float32Array): void {
  const n = samples.length;
  if (n >= FFT_SIZE) {
    for (let i = 0; i < out.length; i++) {
      const k = i * 2;
      const a = samples[k] ?? 0;
      const b = samples[k + 1] ?? 0;
      out[i] = (a + b) * 0.5;
    }
    return;
  }

  const scale = n / out.length;
  for (let i = 0; i < out.length; i++) {
    const idx = Math.floor(i * scale);
    out[i] = samples[idx] ?? 0;
  }
}

/**
 * FFT-based linear autocorrelation. O(N log N).
 * Result is written into acRe for lags 0..sampleCount-1.
 */
function autocorrelationFFT(
  samples: Float32Array,
  acRe: Float32Array,
  acIm: Float32Array,
  prefixSquares: Float64Array,
): number {
  const sampleCount = Math.min(samples.length, FFT_SIZE);

  let mean = 0;
  for (let i = 0; i < sampleCount; i++) mean += samples[i];
  mean /= Math.max(1, sampleCount);

  prefixSquares[0] = 0;
  for (let i = 0; i < sampleCount; i++) {
    const centered = samples[i] - mean;
    acRe[i] = centered;
    prefixSquares[i + 1] = prefixSquares[i] + centered * centered;
  }
  for (let i = sampleCount; i < FFT_SIZE; i++) {
    acRe[i] = 0;
    prefixSquares[i + 1] = prefixSquares[i];
  }
  for (let i = FFT_SIZE; i < acRe.length; i++) acRe[i] = 0;
  acIm.fill(0);

  fft(acRe, acIm);
  for (let i = 0; i < acRe.length; i++) {
    acRe[i] = acRe[i] * acRe[i] + acIm[i] * acIm[i];
    acIm[i] = 0;
  }
  ifft(acRe, acIm);

  return sampleCount;
}

function parabolicInterpolateMin(values: Float32Array, index: number): number {
  if (index <= 0 || index >= values.length - 1) return index;

  const left = values[index - 1];
  const mid = values[index];
  const right = values[index + 1];
  const denom = left - 2 * mid + right;
  if (Math.abs(denom) < 1e-12) return index;

  const offset = 0.5 * (left - right) / denom;
  return index + Math.max(-0.5, Math.min(0.5, offset));
}

function estimatePitchHz(
  sampleRate: number,
  sampleCount: number,
  autocorr: Float32Array,
  prefixSquares: Float64Array,
  yinDiff: Float32Array,
  yinCmndf: Float32Array,
): { pitchHz: number; pitchConfidence: number } {
  const minLag = Math.floor(sampleRate / PITCH_MAX_FREQ);
  const maxLag = Math.min(Math.floor(sampleRate / PITCH_MIN_FREQ), sampleCount - 2);
  if (maxLag <= minLag + 1) return { pitchHz: 0, pitchConfidence: 0 };

  yinCmndf[0] = 1;
  let runningDiffSum = 0;
  let bestLag = 0;
  let bestCmndf = Infinity;

  for (let lag = 1; lag <= maxLag; lag++) {
    const overlap = sampleCount - lag;
    const leftEnergy = prefixSquares[overlap];
    const rightEnergy = prefixSquares[sampleCount] - prefixSquares[lag];
    const diff = Math.max(0, leftEnergy + rightEnergy - 2 * autocorr[lag]);
    yinDiff[lag] = diff;
    runningDiffSum += diff;
    const cmndf = runningDiffSum > 0 ? (diff * lag) / runningDiffSum : 1;
    yinCmndf[lag] = cmndf;

    if (lag >= minLag && cmndf < bestCmndf) {
      bestCmndf = cmndf;
      bestLag = lag;
    }
  }

  let chosenLag = 0;
  let chosenCmndf = Infinity;
  for (let lag = 2; lag <= maxLag; lag++) {
    if (yinCmndf[lag] < PITCH_YIN_THRESHOLD) {
      while (lag + 1 <= maxLag && yinCmndf[lag + 1] < yinCmndf[lag]) lag++;
      if (lag < minLag) return { pitchHz: 0, pitchConfidence: 0 };
      chosenLag = lag;
      chosenCmndf = yinCmndf[lag];
      break;
    }
  }

  if (chosenLag === 0 && bestLag > 0 && bestCmndf < PITCH_MAX_CMNDf) {
    chosenLag = bestLag;
    chosenCmndf = bestCmndf;
  }

  if (chosenLag <= 0) return { pitchHz: 0, pitchConfidence: 0 };

  const refinedLag = parabolicInterpolateMin(yinCmndf, chosenLag);
  const pitchHz = refinedLag > 0 ? sampleRate / refinedLag : 0;
  return {
    pitchHz: Number.isFinite(pitchHz) ? pitchHz : 0,
    pitchConfidence: clamp01(1 - chosenCmndf),
  };
}

/**
 * Analyse a single time-domain window (length FFT_SIZE is ideal).
 * Uses state.frameIndex and fps to compute beat timing.
 */
export function analyzeFrameFromSamples(
  samples: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
  state: AnalyzerState,
  beatMinLevel = DEFAULT_BEAT_MIN_LEVEL,
): AudioData {
  const frameTimeMs = (state.frameIndex / fps) * 1000;
  state.frameIndex += 1;

  let peakRaw = 0;
  let sumSqRaw = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    const a = Math.abs(v);
    if (a > peakRaw) peakRaw = a;
    sumSqRaw += v * v;
  }
  const rmsRaw = Math.sqrt(sumSqRaw / Math.max(1, samples.length));
  const crestFactor = peakRaw / Math.max(1e-9, rmsRaw);
  const loudnessDb = 20 * Math.log10(Math.max(1e-9, rmsRaw));
  const dynamicRangeDb = 20 * Math.log10(Math.max(1e-9, crestFactor));

  // Keep the function's legacy standalone API semantics:
  // callers that pass sensitivity>1 still get a boosted energy field.
  const energyRaw = Math.min(1, rmsRaw * sensitivity);

  const re = state.re;
  const im = state.im;
  const sampleLen = samples.length;
  for (let k = 0; k < FFT_SIZE; k++) {
    const src = Math.floor((k * sampleLen) / FFT_SIZE);
    const sample = src >= 0 && src < sampleLen ? samples[src] : 0;
    re[k] = sample * HANN[k];
    im[k] = 0;
  }

  fft(re, im);

  const binHz = sampleRate / FFT_SIZE;
  const bassEnd = Math.floor(250 / binHz);
  const midEnd = Math.floor(4000 / binHz);
  const subBassEnd = Math.floor(60 / binHz);
  const presenceStart = Math.floor(2000 / binHz);
  const presenceEnd = Math.floor(5000 / binHz);
  const airStart = Math.floor(10000 / binHz);
  const kickStart = Math.floor(40 / binHz);
  const kickEnd = Math.ceil(120 / binHz);
  const snareStart = Math.floor(180 / binHz);
  const snareEnd = Math.ceil(2500 / binHz);
  const hatStart = Math.floor(6000 / binHz);
  const hatEnd = Math.ceil(12000 / binHz);

  const smoothedMag = state.smoothedMag;
  const prevRawMag = state.prevRawMag;
  const powerSpectrum = state.powerSpectrum;
  const clampSmoothing = Math.max(0, Math.min(1, smoothing));
  const kEnd = Math.min(kickEnd, BINS);
  const kBins = Math.max(1, kEnd - kickStart);
  const bEnd = Math.min(bassEnd, BINS);
  const bBins = Math.max(1, bEnd);
  const midBeatEnd = Math.min(presenceEnd, BINS);
  const midBeatBins = Math.max(1, midBeatEnd - bEnd);
  let rawFluxSum = 0;
  let rawKickFluxSum = 0;
  let rawBassFluxSum = 0;
  let rawMidBeatFluxSum = 0;

  for (let b = 0; b < BINS; b++) {
    const binNorm = b === 0 ? FFT_DC_NORM : FFT_SINGLE_SIDED_NORM;
    const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]) * binNorm;
    powerSpectrum[b] = mag * mag;
    const rawNorm = amplitudeToUnit(mag) * sensitivity;
    if (!state.isFirstFrame) {
      const diff = rawNorm - prevRawMag[b];
      if (diff > 0) {
        rawFluxSum += diff;
        if (b < bEnd) rawBassFluxSum += diff;
        if (b >= kickStart && b < kEnd) rawKickFluxSum += diff;
        if (b >= bEnd && b < midBeatEnd) rawMidBeatFluxSum += diff;
      }
    }
    prevRawMag[b] = rawNorm;
    smoothedMag[b] = smoothedMag[b] * clampSmoothing + rawNorm * (1 - clampSmoothing);
  }

  const frequencies = smoothedMag.slice(0, BINS);

  const bass = bandLevelFromPower(powerSpectrum, 0, bassEnd, sensitivity);
  const mid = bandLevelFromPower(powerSpectrum, bassEnd, midEnd, sensitivity);
  const treble = bandLevelFromPower(powerSpectrum, midEnd, BINS, sensitivity);
  const subBass = bandLevelFromPower(powerSpectrum, 0, subBassEnd, sensitivity);
  const presence = bandLevelFromPower(powerSpectrum, presenceStart, presenceEnd, sensitivity);
  const air = bandLevelFromPower(powerSpectrum, airStart, BINS, sensitivity);
  const kick = bandLevelFromPower(powerSpectrum, kickStart, kickEnd, sensitivity);
  const snare = bandLevelFromPower(powerSpectrum, snareStart, snareEnd, sensitivity);
  const hat = bandLevelFromPower(powerSpectrum, hatStart, hatEnd, sensitivity);

  let centroidNumHz = 0;
  let totalPower = 0;
  for (let b = 0; b < BINS; b++) {
    const power = powerSpectrum[b];
    const freqHz = b * binHz;
    centroidNumHz += freqHz * power;
    totalPower += power;
  }
  const nyquistHz = sampleRate * 0.5;
  const centroidHz = totalPower > 0 ? centroidNumHz / totalPower : 0;
  const spectralCentroid = totalPower > 0 ? clamp01(centroidHz / Math.max(1, nyquistHz)) : 0;

  let rolloffBin = 0;
  if (totalPower > 0) {
    const target = totalPower * 0.85;
    let cumulative = 0;
    for (let b = 0; b < BINS; b++) {
      cumulative += powerSpectrum[b];
      if (cumulative >= target) {
        rolloffBin = b;
        break;
      }
    }
  }
  const spectralRolloff = rolloffBin / Math.max(1, BINS - 1);
  const spectralRolloffHz = rolloffBin * binHz;

  let spread = 0;
  let skewness = 0;
  let kurtosis = 0;
  if (totalPower > 0) {
    let m2 = 0;
    let m3 = 0;
    let m4 = 0;
    for (let b = 0; b < BINS; b++) {
      const d = b * binHz - centroidHz;
      const w = powerSpectrum[b];
      m2 += w * d * d;
      m3 += w * d * d * d;
      m4 += w * d * d * d * d;
    }
    const variance = m2 / totalPower;
    const std = Math.sqrt(Math.max(1e-12, variance));
    spread = clamp01(std / Math.max(1, nyquistHz));
    skewness = (m3 / totalPower) / (std * std * std);
    kurtosis = (m4 / totalPower) / (std * std * std * std);
  }

  let geoSum = 0;
  let arithSum = 0;
  const eps = 1e-12;
  for (let b = 0; b < BINS; b++) {
    const v = Math.max(eps, powerSpectrum[b]);
    geoSum += Math.log(v);
    arithSum += v;
  }
  const geoMean = Math.exp(geoSum / BINS);
  const arithMean = arithSum / BINS;
  const spectralFlatness = arithMean > 0 ? Math.min(1, geoMean / arithMean) : 0;
  const noiseRatio = spectralFlatness;
  const tonalRatio = 1 - noiseRatio;

  const flux = state.isFirstFrame ? 0 : Math.min(1, (rawFluxSum / BINS) * 14);
  const kickFlux = state.isFirstFrame ? 0 : Math.min(1, (rawKickFluxSum / kBins) * 3.5);
  const bassFlux = state.isFirstFrame ? 0 : Math.min(1, (rawBassFluxSum / bBins) * 4.5);
  const midBeatFlux = state.isFirstFrame ? 0 : Math.min(1, (rawMidBeatFluxSum / midBeatBins) * 4.5);
  state.prevSmoothedMag.set(smoothedMag);
  state.isFirstFrame = false;

  const waveform = new Float32Array(BINS);
  downsampleWaveform(samples, waveform);

  let peak = 0;
  for (let i = 0; i < waveform.length; i++) {
    const a = Math.abs(waveform[i]);
    if (a > peak) peak = a;
  }
  const targetPeak = 0.95;
  const maxGain = 4;
  const desiredGain = peak > 1e-5 ? Math.min(maxGain, targetPeak / peak) : maxGain;
  const attack = 0.5;
  const release = 0.08;
  const g = desiredGain < state.waveformGain
    ? state.waveformGain + (desiredGain - state.waveformGain) * attack
    : state.waveformGain + (desiredGain - state.waveformGain) * release;
  state.waveformGain = g;
  for (let i = 0; i < waveform.length; i++) {
    const v = waveform[i] * g;
    waveform[i] = Math.abs(v) > 1 ? Math.tanh(v) : v;
  }

  const energy = energyRaw;
  state.energySmoothed = state.energySmoothed * ENERGY_SMOOTH_COEF + energy * (1 - ENERGY_SMOOTH_COEF);

  state.energyHistory[state.historyIndex % BEAT_HISTORY] = energy;
  state.historyIndex += 1;
  const historyCount = Math.min(state.historyIndex, BEAT_HISTORY);
  let avgEnergy = 0;
  for (let i = 0; i < historyCount; i++) avgEnergy += state.energyHistory[i];
  avgEnergy /= historyCount;

  const targetWindow = Math.max(15, Math.round(fps));
  if (state.transientWindowSize !== targetWindow) {
    state.transientWindow = new Uint8Array(targetWindow);
    state.transientIndex = 0;
    state.transientCount = 0;
    state.transientWindowSize = targetWindow;
  }
  const isTransient = flux > 0.08 ? 1 : 0;
  const transientPrev = state.transientWindow[state.transientIndex];
  state.transientWindow[state.transientIndex] = isTransient;
  state.transientIndex = (state.transientIndex + 1) % state.transientWindowSize;
  state.transientCount = state.transientCount + isTransient - transientPrev;
  const transientRate = state.transientCount / state.transientWindowSize;

  let pitchHz = 0;
  let pitchConfidence = 0;
  const pitchSampleCount = autocorrelationFFT(samples, state.acRe, state.acIm, state.acPrefixSquares);
  if (pitchSampleCount >= 4) {
    const estimate = estimatePitchHz(
      sampleRate,
      pitchSampleCount,
      state.acRe,
      state.acPrefixSquares,
      state.yinDiff,
      state.yinCmndf,
    );
    pitchHz = estimate.pitchHz;
    pitchConfidence = estimate.pitchConfidence;
  }

  const pitchClass =
    pitchHz > 0
      ? ((Math.round(12 * Math.log2(pitchHz / 440) + 69)) % 12 + 12) % 12
      : -1;

  const energySlope = state.energySmoothed - state.prevEnergySmoothed;
  state.prevEnergySmoothed = state.energySmoothed;
  const novelty = Math.max(0, Math.min(1, flux * 0.7 + Math.max(0, energySlope) * 2));
  const kickAttack = Math.max(0, kick - state.prevKickLevel);
  const subAttack = Math.max(0, subBass - state.prevSubBassLevel);
  const snareAttack = Math.max(0, snare - state.prevSnareLevel);
  const lowAttack = Math.max(0, kickAttack * 0.72 + subAttack * 0.42);
  const punch = clamp01((crestFactor - 1.7) / 3.4);
  const lowExciter = clamp01(
    kickFlux * 0.95 +
    lowAttack * 0.6 +
    punch * 0.75 +
    Math.max(0, energySlope) * 5.5,
  );

  // Penalise sustained low-end rumble without real attack.
  const sustainPenalty = Math.max(0, subBass - lowAttack * 1.6 - kickFlux * 0.85) * 0.45;
  // Penalise bright/noisy frames that often feel less like a "heart thump".
  const noisePenalty = Math.max(0, hat - kick * 0.9) * 0.16 + noiseRatio * 0.08;
  const freshAttack = clamp01(
    kickFlux * 1.05 +
    lowAttack * 0.82 +
    snareAttack * 0.16 +
    Math.max(0, energySlope) * 4.2,
  );
  const staleLowPenalty = clamp01((kick * 0.7 + subBass * 0.52) - freshAttack * 1.02) * 0.22;
  const staleBroadPenalty = clamp01((rawFluxToImpactHint(flux, transientRate) + punch * 0.16) < 0.1 ? energy * 0.16 : 0);

  const rawImpact = clamp01(
    kick * 0.42 * lowExciter +
    kickFlux * 0.35 +
    lowAttack * 0.28 +
    rawFluxToImpactHint(flux, transientRate) * 0.25 +
    punch * 0.2 +
    snareAttack * 0.08 +
    Math.max(0, energySlope) * 0.5 -
    sustainPenalty -
    noisePenalty -
    staleLowPenalty -
    staleBroadPenalty,
  );

  const floorCoef = rawImpact > state.impactFloor ? IMPACT_FLOOR_RISE : IMPACT_FLOOR_FALL;
  state.impactFloor = state.impactFloor * floorCoef + rawImpact * (1 - floorCoef);
  const peakTarget = Math.max(rawImpact, state.impactFloor + 0.08);
  if (peakTarget > state.impactPeak) {
    state.impactPeak += (peakTarget - state.impactPeak) * IMPACT_PEAK_ATTACK;
  } else {
    state.impactPeak *= IMPACT_PEAK_DECAY;
    if (state.impactPeak < state.impactFloor + 0.08) {
      state.impactPeak = state.impactFloor + 0.08;
    }
  }
  const impactRange = Math.max(0.08, state.impactPeak - state.impactFloor);
  const feltImpact = clamp01((rawImpact - state.impactFloor) / impactRange);
  const rawImpactRise = Math.max(0, rawImpact - state.prevRawImpact);
  const feltImpactRise = Math.max(0, feltImpact - clamp01((state.prevRawImpact - state.impactFloor) / impactRange));
  const eventCandidate = clamp01(
    feltImpact * 0.55 +
    rawImpactRise * 1.5 +
    freshAttack * 0.45 +
    rawFluxToImpactHint(flux, transientRate) * 0.18,
  );
  const cooldownReady = state.impactCooldownFrames <= 0;
  const feltHit =
    cooldownReady &&
    eventCandidate > 0.5 &&
    (rawImpactRise > 0.035 || freshAttack > 0.16 || feltImpactRise > 0.08);
  const feltHitStrength = feltHit
    ? clamp01(
      feltImpact * 0.58 +
      rawImpactRise * 1.15 +
      freshAttack * 0.28 +
      rawFluxToImpactHint(flux, transientRate) * 0.14,
    )
    : 0;
  state.prevRawImpact = rawImpact;
  state.impactCooldownFrames = feltHit
    ? IMPACT_EVENT_REFRACTORY_FRAMES
    : Math.max(0, state.impactCooldownFrames - 1);

  const energyRatio = energy / Math.max(0.0001, avgEnergy);
  const energyExcess = clamp01((energyRatio - 1) / (BEAT_THRESHOLD - 1));
  const beatCandidate = clamp01(
    eventCandidate * 0.42 +
    freshAttack * 0.52 +
    bassFlux * 0.22 +
    kickFlux * 0.36 +
    Math.max(0, energySlope) * 2.4 +
    energyExcess * 0.28 -
    midBeatFlux * 0.24,
  );
  const hasLowBody = kick > 0.08 || subBass > 0.08 || lowAttack > 0.035 || kickFlux >= KICK_FLUX_GATE * 0.6;
  // midBeatFlux < 0.5 rejects mid-band transients that leak into the kick band.
  const hasFreshLowOnset =
    midBeatFlux < 0.5 &&
    (kickFlux >= KICK_FLUX_GATE * 0.75 || lowAttack > 0.045);
  const beatColumnLevel = Math.max(kick, subBass);
  const passesBeatMinLevel = beatColumnLevel >= clamp01(beatMinLevel);
  const midGrowthDominant =
    midBeatFlux > Math.max(0.08, bassFlux * 1.35, kickFlux * 1.2) &&
    lowAttack < 0.06;
  const snareAttackDominant =
    snareAttack > Math.max(0.08, kickAttack * 1.2, subAttack * 1.6) &&
    kickFlux < KICK_FLUX_GATE * 1.75;
  const midBodyDominant =
    snare > Math.max(0.35, subBass * 1.1) &&
    spectralRolloffHz > 500 &&
    lowAttack < 0.24;
  const hasFreshOnset =
    feltHit ||
    freshAttack > 0.16 ||
    kickFlux >= KICK_FLUX_GATE ||
    rawImpactRise > 0.035 ||
    energyExcess > 0.55;
  const gapOk = frameTimeMs - state.lastBeatTime >= MIN_BEAT_GAP_MS;
  const loudEnoughForBeat = rmsRaw >= BEAT_MIN_RMS || peakRaw >= BEAT_MIN_PEAK;
  const minHistory = Math.min(BEAT_HISTORY, Math.max(BEAT_MIN_HISTORY_FRAMES, Math.round(fps * 0.3)));
  const isBeat =
    historyCount >= minHistory &&
    gapOk &&
    loudEnoughForBeat &&
    passesBeatMinLevel &&
    hasLowBody &&
    hasFreshLowOnset &&
    hasFreshOnset &&
    !snareAttackDominant &&
    !midBodyDominant &&
    (!midGrowthDominant || kickFlux >= KICK_FLUX_GATE || lowAttack > 0.075) &&
    beatCandidate > 0.34;

  if (isBeat) {
    state.lastBeatStrength = Math.max(
      feltHitStrength,
      Math.min(1, beatCandidate),
      Math.min(1, energyExcess),
    );
    state.lastBeatTime = frameTimeMs;
    state.beatTimes.push(frameTimeMs);
    if (state.beatTimes.length > 8) state.beatTimes.shift();

    if (state.beatTimes.length >= 4) {
      const recent = state.beatTimes.slice(-8);
      let intervalSum = 0;
      for (let i = 1; i < recent.length; i++) {
        intervalSum += recent[i] - recent[i - 1];
      }
      const avgInterval = intervalSum / (recent.length - 1);
      if (avgInterval > 0) {
        state.estimatedBpm = Math.round(60000 / avgInterval);
      }
    }
  }

  const timeSinceLastBeat = state.lastBeatTime >= 0 ? frameTimeMs - state.lastBeatTime : 999999;
  const beatIntervalMs = state.estimatedBpm > 0 ? 60000 / state.estimatedBpm : 0;
  const beatPhase =
    beatIntervalMs > 0 && state.lastBeatTime >= 0
      ? (timeSinceLastBeat % beatIntervalMs) / beatIntervalMs
      : 0;

  let tempoStability = 0;
  if (state.beatTimes.length >= 4) {
    const recent = state.beatTimes.slice(-8);
    const intervals: number[] = [];
    for (let i = 1; i < recent.length; i++) intervals.push(recent[i] - recent[i - 1]);
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    if (mean > 0) {
      const varSum = intervals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / intervals.length;
      const cv = Math.sqrt(varSum) / mean;
      tempoStability = Math.max(0, Math.min(1, 1 - cv / 0.3));
    }
  }
  const beatConfidence = Math.min(1, state.lastBeatStrength * 0.7 + tempoStability * 0.3);

  state.prevKickLevel = kick;
  state.prevSubBassLevel = subBass;
  state.prevSnareLevel = snare;

  const octaveBands = computeOctaveBands(frequencies, sampleRate);

  return {
    frequencies,
    waveform,
    octaveBands,
    bass,
    mid,
    treble,
    subBass,
    presence,
    air,
    spectralCentroid,
    spectralFlux: flux,
    energy,
    energySmoothed: Math.min(1, state.energySmoothed),
    isBeat,
    bpm: state.estimatedBpm,
    beatStrength: state.lastBeatStrength,
    timeSinceLastBeat,
    beatPhase,
    deltaTime: 1 / fps,

    onsetStrength: flux,
    kick,
    snare,
    hat,
    beatConfidence,
    tempoStability,
    transientRate,
    pitchHz,
    pitchClass,
    pitchConfidence,
    tonalRatio,
    noiseRatio,
    spectralRolloff,
    spectralRolloffHz,
    spectralFlatness,
    spectralSpread: spread,
    spectralSkewness: skewness,
    spectralKurtosis: kurtosis,
    crestFactor,
    loudnessDb,
    dynamicRangeDb,
    energySlope,
    novelty,
    feltImpact,
    feltHit,
    feltHitStrength,
    rawImpact,
    impactFloor: state.impactFloor,
    impactPeak: state.impactPeak,
    impactEventCandidate: eventCandidate,
    freshAttack,
  };
}
