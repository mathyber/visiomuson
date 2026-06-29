import type { AudioData } from './audioData.js';
import type { CrossingConfig } from './audioDefaults.js';

export const FFT_SIZE = 8192;  // 4x больше = намного лучше качество спектра как в audioMotion
export const BINS = FFT_SIZE / 2;
const AUTOCORR_FFT_SIZE = FFT_SIZE * 2;

const ENERGY_SMOOTH_COEF = 0.92;

// ── Beat detection ──────────────────────────────────────────────────────────
const BEAT_INTERVAL_BUF_SIZE = 8;
// Two cascaded single-pole IIR lowpass filters at 40 Hz and 120 Hz form a
// bandpass 40–120 Hz (kick body). α = 1 − exp(−2π·fc/fs).
const BEAT_BP_LP1_ALPHA = 0.01557;  // LP at 120 Hz, fs = 48 000
const BEAT_BP_LP2_ALPHA = 0.00523;  // LP at  40 Hz, fs = 48 000
// Asymmetric floor tracking:
//   warmup         — fast EMA so floor reaches bass level before detection starts
//   signal falling — moderate drop (τ ≈ 100 frames / 3.3 s) so floor returns to
//                    bass level within a couple of seconds after kicks stop
//   signal rising  — VERY slow rise (τ ≈ 3333 frames / ~110 s) so kick transients
//                    barely inflate the floor; at 120 BPM, kicks contribute < 1%
//                    above the bass baseline (floor_ss ≈ bass_level + 2%)
// BEAT_FLOOR_MIN: absolute minimum floor so the threshold never drops into noise
// after a long silence; set so that threshold_min (= min × MULT) stays above a
// typical bass BP level, preventing spam when music restarts after silence.
const BEAT_WARMUP_ALPHA   = 0.10;    // fast init during warmup
const BEAT_FLOOR_DROP     = 0.01;    // moderate drop toward new minimum
const BEAT_FLOOR_RISE     = 0.0003;  // very slow rise (kicks barely inflate floor)
const BEAT_FLOOR_MIN      = 0.020;   // absolute floor minimum (threshold ≥ 0.06)
const BEAT_THRESHOLD_MULT = 3.0;     // kick peak must be 3× above background peak
const BEAT_FLOOR_INIT     = 0.025;   // initial floor (threshold starts at 0.075)
const BEAT_REFRACTORY_SEC = 0.32;    // minimum gap between beats (~187 BPM max)
const BEAT_WARMUP         = 20;      // frames before detection enables (~0.67 s at 30 fps)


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
  /** Stores log1p(rawNorm) from the previous frame — used for log-domain spectral flux. */
  prevRawMag: Float32Array;
  powerSpectrum: Float32Array;
  energySmoothed: number;
  prevEnergySmoothed: number;
  isFirstFrame: boolean;
  frameIndex: number;
  waveformGain: number;
  re: Float32Array;
  im: Float32Array;
  acRe: Float32Array;
  acIm: Float32Array;
  acPrefixSquares: Float64Array;
  yinDiff: Float32Array;
  yinCmndf: Float32Array;
  // Beat detection
  beatFloor: number;
  beatLp1State: number;
  beatLp2State: number;
  beatTimeSec: number;
  beatIntervalBuf: Float32Array;
  beatIntervalBufIdx: number;
  beatIntervalBufFilled: number;
  beatBpm: number;
  beatStrengthLast: number;
  // Crossing detector
  crossingRawBins: Float32Array;     // BINS — raw mag (sensitivity=1) populated each FFT frame
  crossingRawBandsBuf: Float32Array; // 30 — reusable output buffer for raw octave bands
  crossingPrevAbove: boolean;
  crossingHoldCounter: number;
}

export function createAnalyzerState(): AnalyzerState {
  return {
    smoothedMag: new Float32Array(BINS),
    prevSmoothedMag: new Float32Array(BINS),
    prevRawMag: new Float32Array(BINS),
    powerSpectrum: new Float32Array(BINS),
    energySmoothed: 0,
    prevEnergySmoothed: 0,
    isFirstFrame: true,
    frameIndex: 0,
    waveformGain: 1,
    re: new Float32Array(FFT_SIZE),
    im: new Float32Array(FFT_SIZE),
    acRe: new Float32Array(AUTOCORR_FFT_SIZE),
    acIm: new Float32Array(AUTOCORR_FFT_SIZE),
    acPrefixSquares: new Float64Array(FFT_SIZE + 1),
    yinDiff: new Float32Array(FFT_SIZE),
    yinCmndf: new Float32Array(FFT_SIZE),
    beatFloor: BEAT_FLOOR_INIT,
    beatLp1State: 0,
    beatLp2State: 0,
    beatTimeSec: 999,
    beatIntervalBuf: new Float32Array(BEAT_INTERVAL_BUF_SIZE),
    beatIntervalBufIdx: 0,
    beatIntervalBufFilled: 0,
    beatBpm: 0,
    beatStrengthLast: 0,
    crossingRawBins: new Float32Array(BINS),
    crossingRawBandsBuf: new Float32Array(30),
    crossingPrevAbove: false,
    crossingHoldCounter: 0,
  };
}

export function resetAnalyzerState(state: AnalyzerState): void {
  state.smoothedMag.fill(0);
  state.prevSmoothedMag.fill(0);
  state.prevRawMag.fill(0);
  state.powerSpectrum.fill(0);
  state.energySmoothed = 0;
  state.prevEnergySmoothed = 0;
  state.isFirstFrame = true;
  state.frameIndex = 0;
  state.waveformGain = 1;
  state.re.fill(0);
  state.im.fill(0);
  state.acRe.fill(0);
  state.acIm.fill(0);
  state.acPrefixSquares.fill(0);
  state.yinDiff.fill(0);
  state.yinCmndf.fill(0);
  state.beatFloor = BEAT_FLOOR_INIT;
  state.beatLp1State = 0;
  state.beatLp2State = 0;
  state.beatTimeSec = 999;
  state.beatIntervalBuf.fill(0);
  state.beatIntervalBufIdx = 0;
  state.beatIntervalBufFilled = 0;
  state.beatBpm = 0;
  state.beatStrengthLast = 0;
  state.crossingRawBins.fill(0);
  state.crossingRawBandsBuf.fill(0);
  state.crossingPrevAbove = false;
  state.crossingHoldCounter = 0;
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
  out?: Float32Array,        // optional pre-allocated output buffer (length 30)
): Float32Array {
  const OCTAVE_BANDS = 30;  // 1/3-octave bands = more musical than discrete frequencies
  const bands = out ?? new Float32Array(OCTAVE_BANDS);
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
 * Beat detection fields in the returned AudioData are always zero/false —
 * beat tracking has been removed; plug in an external algorithm if needed.
 */
export function analyzeFrameFromSamples(
  samples: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
  state: AnalyzerState,
  beatSensitivity = 1,
  crossingConfig?: CrossingConfig,
): AudioData {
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

  // Log-domain spectral flux (full-spectrum — used for onsetStrength / novelty).
  let fullLogFluxSum = 0;
  const canComputeFlux = state.frameIndex >= 3;

  for (let b = 0; b < BINS; b++) {
    const binNorm = b === 0 ? FFT_DC_NORM : FFT_SINGLE_SIDED_NORM;
    const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]) * binNorm;
    powerSpectrum[b] = mag * mag;
    const rawUnit = amplitudeToUnit(mag);
    const rawNorm = rawUnit * sensitivity;
    const logMag = Math.log1p(rawNorm);
    if (canComputeFlux) {
      const diff = logMag - prevRawMag[b];
      if (diff > 0) fullLogFluxSum += diff;
    }
    prevRawMag[b] = logMag;
    smoothedMag[b] = smoothedMag[b] * clampSmoothing + rawNorm * (1 - clampSmoothing);
    state.crossingRawBins[b] = rawUnit;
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

  const fullLogFlux = canComputeFlux ? fullLogFluxSum / BINS : 0;
  const flux = Math.min(1, fullLogFlux * 4);

  // ── Beat detection ──────────────────────────────────────────────────────
  // Bandpass 40–120 Hz via two cascaded single-pole IIR lowpass filters.
  // Use peak (max |bp|) per hop — reacts faster than RMS to the kick onset.
  // Floor = EMA of recent peaks, but ONLY updated on non-beat frames so that
  // the kick does not inflate the threshold for the next beat.
  const hopLen = Math.min(samples.length, Math.max(1, Math.round(sampleRate / fps)));
  let lp1 = state.beatLp1State;
  let lp2 = state.beatLp2State;
  let kickBpPeak = 0;
  for (let i = samples.length - hopLen; i < samples.length; i++) {
    lp1 = BEAT_BP_LP1_ALPHA * samples[i] + (1 - BEAT_BP_LP1_ALPHA) * lp1;
    lp2 = BEAT_BP_LP2_ALPHA * samples[i] + (1 - BEAT_BP_LP2_ALPHA) * lp2;
    const bp = Math.abs(lp1 - lp2);
    if (bp > kickBpPeak) kickBpPeak = bp;
  }
  state.beatLp1State = lp1;
  state.beatLp2State = lp2;

  // Asymmetric floor:
  //   warmup         — fast EMA so floor settles to bass level before detection starts
  //   signal falling — slow decay so threshold doesn't drop into noise between notes
  //   signal rising  — very slow rise so brief kick spikes don't inflate the threshold
  if (state.frameIndex < BEAT_WARMUP) {
    state.beatFloor += (kickBpPeak - state.beatFloor) * BEAT_WARMUP_ALPHA;
  } else if (kickBpPeak < state.beatFloor) {
    state.beatFloor = Math.max(BEAT_FLOOR_MIN, state.beatFloor * (1 - BEAT_FLOOR_DROP) + kickBpPeak * BEAT_FLOOR_DROP);
  } else {
    state.beatFloor += (kickBpPeak - state.beatFloor) * BEAT_FLOOR_RISE;
  }
  const beatThreshold = state.beatFloor * (BEAT_THRESHOLD_MULT / Math.max(0.1, beatSensitivity));

  // Advance time since last beat.
  state.beatTimeSec += 1 / fps;

  const beatEventCand = Math.min(1, kickBpPeak / Math.max(beatThreshold, 1e-9));

  let isBeat = false;
  let beatStrengthNow = 0;

  if (
    state.frameIndex >= BEAT_WARMUP &&
    kickBpPeak > beatThreshold &&
    state.beatTimeSec >= BEAT_REFRACTORY_SEC &&
    rmsRaw > 0.003
  ) {
    isBeat = true;
    beatStrengthNow = clamp01(
      (kickBpPeak - beatThreshold) / Math.max(beatThreshold, 1e-9),
    );

    // Only store intervals that imply a plausible tempo (45–250 BPM).
    const interval = state.beatTimeSec;
    if (interval >= 60 / 250 && interval <= 60 / 45) {
      state.beatIntervalBuf[state.beatIntervalBufIdx] = interval;
      state.beatIntervalBufIdx = (state.beatIntervalBufIdx + 1) % BEAT_INTERVAL_BUF_SIZE;
      if (state.beatIntervalBufFilled < BEAT_INTERVAL_BUF_SIZE) state.beatIntervalBufFilled++;
    }

    state.beatTimeSec = 0;
    state.beatStrengthLast = beatStrengthNow;
  }

  // BPM and tempo stability from recent intervals.
  let beatBpmOut = state.beatBpm;
  let tempoStabOut = 0;
  const beatIntN = state.beatIntervalBufFilled;
  if (beatIntN >= 2) {
    let iSum = 0;
    for (let i = 0; i < beatIntN; i++) iSum += state.beatIntervalBuf[i];
    const iMean = iSum / beatIntN;
    let iVar = 0;
    for (let i = 0; i < beatIntN; i++) {
      const d = state.beatIntervalBuf[i] - iMean;
      iVar += d * d;
    }
    iVar /= beatIntN;
    beatBpmOut = Math.round(60 / iMean);
    state.beatBpm = beatBpmOut;
    const cv = iMean > 0 ? Math.sqrt(iVar) / iMean : 1;
    tempoStabOut = Math.max(0, 1 - cv * 3);
  }

  const beatPeriodSec = beatBpmOut > 0 ? 60 / beatBpmOut : 0;
  const beatPhaseOut = beatPeriodSec > 0
    ? Math.min(1, state.beatTimeSec / beatPeriodSec)
    : 0;
  const timeSinceLastBeatMs = state.beatTimeSec * 1000;
  const beatConfOut = tempoStabOut * Math.min(1, beatIntN / 4);
  // Decaying envelopes after each beat.
  const feltImpactOut = state.beatStrengthLast * Math.exp(-state.beatTimeSec / 0.25);
  const freshAttackOut = state.beatStrengthLast * Math.exp(-state.beatTimeSec / 0.06);
  // ── End beat detection ─────────────────────────────────────────────────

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
  const novelty = Math.max(0, Math.min(1, flux * 0.6 + Math.max(0, energySlope) * 1.5));

  const transientRate = Math.min(1, fullLogFlux * 12);

  const octaveBands = computeOctaveBands(frequencies, sampleRate);
  const rawOctaveBands = computeOctaveBands(state.crossingRawBins, sampleRate, state.crossingRawBandsBuf);

  // ── Crossing detector ──────────────────────────────────────────────────────
  let crossingActive = false;
  let crossingLevel = 0;
  if (crossingConfig?.enabled) {
    const BANDS = 30;
    const leftIdx  = Math.max(0, Math.floor(crossingConfig.freqMin * BANDS));
    const rightIdx = Math.min(BANDS - 1, Math.ceil(crossingConfig.freqMax * BANDS));
    let maxInZone = 0;
    for (let i = leftIdx; i <= rightIdx; i++) {
      if (rawOctaveBands[i] > maxInZone) maxInZone = rawOctaveBands[i];
    }
    crossingLevel = maxInZone;
    const exitThreshold = crossingConfig.threshold - crossingConfig.hysteresis;
    const isAbove = state.crossingPrevAbove
      ? maxInZone > exitThreshold
      : maxInZone > crossingConfig.threshold;
    const crossed = isAbove && !state.crossingPrevAbove;
    state.crossingPrevAbove = isAbove;
    if (crossed) state.crossingHoldCounter = crossingConfig.holdFrames;
    else if (state.crossingHoldCounter > 0) state.crossingHoldCounter--;
    crossingActive = state.crossingHoldCounter > 0;
  }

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
    bpm: beatBpmOut,
    beatStrength: state.beatStrengthLast,
    timeSinceLastBeat: timeSinceLastBeatMs,
    beatPhase: beatPhaseOut,
    deltaTime: 1 / fps,

    onsetStrength: flux,
    kick,
    snare,
    hat,
    beatConfidence: beatConfOut,
    tempoStability: tempoStabOut,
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
    feltImpact: feltImpactOut,
    feltHit: isBeat,
    feltHitStrength: isBeat ? beatStrengthNow : 0,
    rawImpact: kickBpPeak,
    impactFloor: state.beatFloor,
    impactPeak: beatThreshold,
    impactEventCandidate: beatEventCand,
    freshAttack: freshAttackOut,
    rawOctaveBands,
    crossingActive,
    crossingLevel,
    crossingFreqMin: crossingConfig?.freqMin ?? 0,
    crossingFreqMax: crossingConfig?.freqMax ?? 0.3,
    crossingThreshold: crossingConfig?.threshold ?? 0.5,
  };
}
