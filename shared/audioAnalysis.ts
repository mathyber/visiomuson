import type { AudioData } from './audioData.js';

export const FFT_SIZE = 2048;
export const BINS = FFT_SIZE / 2;

const BEAT_HISTORY = 43;
const BEAT_THRESHOLD = 1.3;
const MIN_BEAT_GAP_MS = 250;
const KICK_FLUX_GATE = 0.2;
const ENERGY_SMOOTH_COEF = 0.92;

const HANN = new Float32Array(FFT_SIZE);
let HANN_SUM = 0;
for (let i = 0; i < FFT_SIZE; i++) {
  HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  HANN_SUM += HANN[i];
}
// Correct amplitude normalisation factor for Hann window.
// Dividing by HANN_SUM (≈ FFT_SIZE/2) instead of FFT_SIZE gives true peak
// amplitude for tones; without this, magnitudes are ~2× too low.
const FFT_NORM = 2 / HANN_SUM;

export interface AnalyzerState {
  smoothedMag: Float32Array;
  prevSmoothedMag: Float32Array;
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
  // Extra FFT buffers for pitch autocorrelation via FFT convolution
  acRe: Float32Array;
  acIm: Float32Array;
}

export function createAnalyzerState(): AnalyzerState {
  return {
    smoothedMag: new Float32Array(BINS),
    prevSmoothedMag: new Float32Array(BINS),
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
    acRe: new Float32Array(FFT_SIZE),
    acIm: new Float32Array(FFT_SIZE),
  };
}

export function resetAnalyzerState(state: AnalyzerState): void {
  state.smoothedMag.fill(0);
  state.prevSmoothedMag.fill(0);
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
}

/**
 * Cooley-Tukey radix-2 in-place FFT.
 * re and im must have length that is a power of 2.
 */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;

  // Bit-reversal permutation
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

  // FFT butterfly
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

/**
 * Inverse FFT (conjugate, forward FFT, conjugate, scale by 1/N).
 */
function ifft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  // conjugate
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fft(re, im);
  // conjugate + scale
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= inv;
    im[i] = -im[i] * inv;
  }
}

function rmsVal(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

function bandAverage(data: Float32Array, start: number, end: number): number {
  const clampedEnd = Math.min(end, data.length);
  if (clampedEnd <= start) return 0;
  let sum = 0;
  for (let i = start; i < clampedEnd; i++) sum += data[i];
  return sum / (clampedEnd - start);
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
 * FFT-based autocorrelation. O(N log N).
 * Result written into acRe (lag 0..N-1). acRe and acIm are scratch buffers.
 *
 * We compute: R[lag] = IFFT( |FFT(x)|² )
 * This is the circular autocorrelation; for our purposes (pitch detection
 * over a short window) circular vs linear doesn't matter since the signal
 * is already windowed and the pitch period << frame length.
 */
function autocorrelationFFT(
  samples: Float32Array,
  acRe: Float32Array,
  acIm: Float32Array,
): void {
  const n = acRe.length; // FFT_SIZE

  // Copy windowed signal into acRe (zero-pad if samples.length < n)
  const len = Math.min(samples.length, n);
  for (let i = 0; i < len; i++) acRe[i] = samples[i];
  for (let i = len; i < n; i++) acRe[i] = 0;
  acIm.fill(0);

  fft(acRe, acIm);

  // Power spectrum: replace with |X|²
  for (let i = 0; i < n; i++) {
    acRe[i] = acRe[i] * acRe[i] + acIm[i] * acIm[i];
    acIm[i] = 0;
  }

  ifft(acRe, acIm);
  // acRe now holds circular autocorrelation, normalised by 1/N.
  // acRe[0] = sum(x²) = energy (used for normalisation below).
}

/**
 * Analyse a single time-domain window (length FFT_SIZE is ideal).
 * Uses `state.frameIndex` and `fps` to compute beat timing.
 */
export function analyzeFrameFromSamples(
  samples: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
  state: AnalyzerState,
): AudioData {
  const frameTimeMs = (state.frameIndex / fps) * 1000;
  state.frameIndex += 1;

  // ─── Raw time-domain stats (before any modification) ────────────────────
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

  // ─── Energy from raw samples (correct base for beat detection) ──────────
  // Previously this was computed from the gain-normalised waveform, which
  // caused beat detection to operate on a compressed signal.
  const energyRaw = Math.min(1, rmsRaw * sensitivity);

  // ─── FFT ────────────────────────────────────────────────────────────────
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

  // ─── Frequency-domain normalisation ─────────────────────────────────────
  // FFT_NORM = 2 / HANN_SUM  (factor 2 for single-sided spectrum,
  // HANN_SUM instead of FFT_SIZE for correct amplitude with Hann window).
  const binHz = sampleRate / FFT_SIZE;
  const bassEnd        = Math.floor(250   / binHz);
  const midEnd         = Math.floor(4000  / binHz);
  const subBassEnd     = Math.floor(60    / binHz);
  const presenceStart  = Math.floor(2000  / binHz);
  const presenceEnd    = Math.floor(5000  / binHz);
  const airStart       = Math.floor(10000 / binHz);
  const kickStart      = Math.floor(40    / binHz);
  const kickEnd        = Math.ceil(120    / binHz);
  const snareStart     = Math.floor(180   / binHz);
  const snareEnd       = Math.ceil(2500   / binHz);
  const hatStart       = Math.floor(6000  / binHz);
  const hatEnd         = Math.ceil(12000  / binHz);

  const smoothedMag     = state.smoothedMag;
  const prevSmoothedMag = state.prevSmoothedMag;
  const clampSmoothing  = Math.max(0, Math.min(1, smoothing));

  for (let b = 0; b < BINS; b++) {
    // Correct amplitude: use FFT_NORM (= 2/HANN_SUM) instead of 2/FFT_SIZE
    const mag  = Math.sqrt(re[b] * re[b] + im[b] * im[b]) * FFT_NORM;
    const db   = 20 * Math.log10(Math.max(mag, 1e-10));
    const norm = Math.max(0, (db + 100) / 100) * sensitivity;
    smoothedMag[b] = smoothedMag[b] * clampSmoothing + norm * (1 - clampSmoothing);
  }

  const frequencies = smoothedMag.slice(0, BINS) as Float32Array<ArrayBuffer>;

  const bass     = Math.min(1, bandAverage(frequencies, 0,            bassEnd));
  const mid      = Math.min(1, bandAverage(frequencies, bassEnd,      midEnd));
  const treble   = Math.min(1, bandAverage(frequencies, midEnd,       BINS));
  const subBass  = Math.min(1, bandAverage(frequencies, 0,            subBassEnd));
  const presence = Math.min(1, bandAverage(frequencies, presenceStart, presenceEnd));
  const air      = Math.min(1, bandAverage(frequencies, airStart,     BINS));
  const kick     = Math.min(1, bandAverage(frequencies, kickStart,    kickEnd));
  const snare    = Math.min(1, bandAverage(frequencies, snareStart,   snareEnd));
  const hat      = Math.min(1, bandAverage(frequencies, hatStart,     hatEnd));

  // ─── Spectral centroid (0–1) ─────────────────────────────────────────────
  let centroidNum = 0;
  let centroidDen = 0;
  for (let b = 0; b < BINS; b++) {
    centroidNum += b * frequencies[b];
    centroidDen += frequencies[b];
  }
  const spectralCentroid = centroidDen > 0 ? (centroidNum / centroidDen) / (BINS - 1) : 0;

  // ─── Spectral rolloff (85% energy) ──────────────────────────────────────
  // Fixed: now uses sum of squared magnitudes (energy) not amplitudes.
  let rolloffBin = 0;
  if (centroidDen > 0) {
    let energyTotal = 0;
    for (let b = 0; b < BINS; b++) energyTotal += frequencies[b] * frequencies[b];
    const target = energyTotal * 0.85;
    let cumulative = 0;
    for (let b = 0; b < BINS; b++) {
      cumulative += frequencies[b] * frequencies[b];
      if (cumulative >= target) { rolloffBin = b; break; }
    }
  }
  const spectralRolloff   = rolloffBin / Math.max(1, BINS - 1);
  const spectralRolloffHz = rolloffBin * binHz;

  // ─── Spectral spread, skewness, kurtosis (in Hz) ────────────────────────
  // Fixed: compute moments in Hz (b * binHz) not in raw bin indices,
  // so values are consistent across different sampleRate / FFT_SIZE configs.
  let spread   = 0;
  let skewness = 0;
  let kurtosis = 0;
  if (centroidDen > 0) {
    const meanHz = (centroidNum / centroidDen) * binHz;
    let m2 = 0, m3 = 0, m4 = 0;
    for (let b = 0; b < BINS; b++) {
      const d = b * binHz - meanHz;
      const w = frequencies[b];
      m2 += w * d * d;
      m3 += w * d * d * d;
      m4 += w * d * d * d * d;
    }
    const varVal  = m2 / centroidDen;
    const std     = Math.sqrt(Math.max(1e-12, varVal));
    const nyquist = (BINS - 1) * binHz;
    spread   = std / Math.max(1, nyquist);                     // 0–1 relative to Nyquist
    skewness = (m3 / centroidDen) / (std * std * std);
    kurtosis = (m4 / centroidDen) / (std * std * std * std);
  }

  // ─── Spectral flatness (noise ratio) ────────────────────────────────────
  let geoSum   = 0;
  let arithSum = 0;
  const eps    = 1e-12;
  for (let b = 0; b < BINS; b++) {
    const v  = Math.max(eps, frequencies[b]);
    geoSum  += Math.log(v);
    arithSum += v;
  }
  const geoMean        = Math.exp(geoSum / BINS);
  const arithMean      = arithSum / BINS;
  const spectralFlatness = arithMean > 0 ? Math.min(1, geoMean / arithMean) : 0;
  const noiseRatio     = spectralFlatness;
  const tonalRatio     = 1 - noiseRatio;

  // ─── Spectral flux + kick flux ───────────────────────────────────────────
  let flux     = 0;
  let kickFlux = 0;
  if (!state.isFirstFrame) {
    for (let b = 0; b < BINS; b++) {
      const diff = smoothedMag[b] - prevSmoothedMag[b];
      if (diff > 0) flux += diff;
    }
    flux = Math.min(1, (flux / BINS) * 20);

    const kEnd     = Math.min(kickEnd, BINS);
    const kBins    = Math.max(1, kEnd - kickStart);
    let kickFluxSum = 0;
    for (let b = kickStart; b < kEnd; b++) {
      const diff = smoothedMag[b] - prevSmoothedMag[b];
      if (diff > 0) kickFluxSum += diff;
    }
    kickFlux = Math.min(1, (kickFluxSum / kBins) * 5);
  }
  prevSmoothedMag.set(smoothedMag);
  state.isFirstFrame = false;

  // ─── Waveform (display only) ─────────────────────────────────────────────
  const waveform = new Float32Array(BINS) as Float32Array<ArrayBuffer>;
  downsampleWaveform(samples, waveform);

  // Normalise waveform peaks smoothly for rendering.
  // Fast attack, slow release so the line doesn't "pump" each frame.
  let peak = 0;
  for (let i = 0; i < waveform.length; i++) {
    const a = Math.abs(waveform[i]);
    if (a > peak) peak = a;
  }
  const targetPeak  = 0.95;
  const maxGain     = 4;
  const desiredGain = peak > 1e-5 ? Math.min(maxGain, targetPeak / peak) : maxGain;
  const attack      = 0.5;
  const release     = 0.08;
  const g = desiredGain < state.waveformGain
    ? state.waveformGain + (desiredGain - state.waveformGain) * attack
    : state.waveformGain + (desiredGain - state.waveformGain) * release;
  state.waveformGain = g;
  for (let i = 0; i < waveform.length; i++) {
    const v    = waveform[i] * g;
    waveform[i] = Math.abs(v) > 1 ? Math.tanh(v) : v;
  }

  // ─── Energy (from raw samples, used for beat detection) ──────────────────
  const energy = energyRaw;
  state.energySmoothed = state.energySmoothed * ENERGY_SMOOTH_COEF + energy * (1 - ENERGY_SMOOTH_COEF);

  // ─── Beat detection ──────────────────────────────────────────────────────
  state.energyHistory[state.historyIndex % BEAT_HISTORY] = energy;
  state.historyIndex += 1;
  const historyCount = Math.min(state.historyIndex, BEAT_HISTORY);
  let avgEnergy = 0;
  for (let i = 0; i < historyCount; i++) avgEnergy += state.energyHistory[i];
  avgEnergy /= historyCount;

  const gapOk  = frameTimeMs - state.lastBeatTime >= MIN_BEAT_GAP_MS;
  const isBeat =
    historyCount >= BEAT_HISTORY &&
    energy > avgEnergy * BEAT_THRESHOLD &&
    kickFlux >= KICK_FLUX_GATE &&
    gapOk;

  if (isBeat) {
    state.lastBeatStrength = Math.min(
      1,
      ((energy / Math.max(0.0001, avgEnergy)) - 1) / (BEAT_THRESHOLD - 1),
    );
    state.lastBeatTime = frameTimeMs;
    state.beatTimes.push(frameTimeMs);

    if (state.beatTimes.length >= 4) {
      const recent = state.beatTimes.slice(-8);
      let intervalSum = 0;
      for (let b = 1; b < recent.length; b++) {
        intervalSum += recent[b] - recent[b - 1];
      }
      const avgInterval = intervalSum / (recent.length - 1);
      if (avgInterval > 0) {
        state.estimatedBpm = Math.round(60000 / avgInterval);
      }
    }
  }

  const timeSinceLastBeat = state.lastBeatTime >= 0 ? frameTimeMs - state.lastBeatTime : 999999;
  const beatIntervalMs    = state.estimatedBpm > 0 ? 60000 / state.estimatedBpm : 0;
  const beatPhase =
    beatIntervalMs > 0 && state.lastBeatTime >= 0
      ? (timeSinceLastBeat % beatIntervalMs) / beatIntervalMs
      : 0;

  // Tempo stability from recent beat intervals
  let tempoStability = 0;
  if (state.beatTimes.length >= 4) {
    const recent    = state.beatTimes.slice(-8);
    const intervals: number[] = [];
    for (let i = 1; i < recent.length; i++) intervals.push(recent[i] - recent[i - 1]);
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    if (mean > 0) {
      const varSum = intervals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / intervals.length;
      const cv     = Math.sqrt(varSum) / mean;
      tempoStability = Math.max(0, Math.min(1, 1 - cv / 0.3));
    }
  }
  const beatConfidence = Math.min(1, state.lastBeatStrength * 0.7 + tempoStability * 0.3);

  // ─── Transient rate ───────────────────────────────────────────────────────
  const targetWindow = Math.max(15, Math.round(fps));
  if (state.transientWindowSize !== targetWindow) {
    state.transientWindow     = new Uint8Array(targetWindow);
    state.transientIndex      = 0;
    state.transientCount      = 0;
    state.transientWindowSize = targetWindow;
  }
  const isTransient = flux > 0.08 ? 1 : 0;
  const prev        = state.transientWindow[state.transientIndex];
  state.transientWindow[state.transientIndex] = isTransient;
  state.transientIndex  = (state.transientIndex + 1) % state.transientWindowSize;
  state.transientCount  = state.transientCount + isTransient - prev;
  const transientRate   = state.transientCount / state.transientWindowSize;

  // ─── Pitch estimation (FFT-based autocorrelation, O(N log N)) ────────────
  // Previously a naive O(N²) double loop; replaced with circular autocorrelation
  // via FFT: R = IFFT(|FFT(x)|²). Much cheaper at FFT_SIZE=2048.
  let pitchHz         = 0;
  let pitchConfidence = 0;

  const minFreq    = 50;
  const maxFreq    = 1000;
  const minLag     = Math.floor(sampleRate / maxFreq);
  const maxLag     = Math.min(Math.floor(sampleRate / minFreq), FFT_SIZE - 1);

  if (maxLag > minLag + 2) {
    autocorrelationFFT(samples, state.acRe, state.acIm);
    // acRe[0] = normalised energy (sum(x²) / FFT_SIZE)
    const r0 = state.acRe[0];

    let bestLag  = 0;
    let bestCorr = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const r = state.acRe[lag];
      if (r > bestCorr) { bestCorr = r; bestLag = lag; }
    }

    // Normalised autocorrelation coefficient: r(lag) / r(0), range [−1, 1]
    pitchConfidence = r0 > 1e-9 ? Math.max(0, Math.min(1, bestCorr / r0)) : 0;
    if (pitchConfidence > 0.2 && bestLag > 0) {
      pitchHz = sampleRate / bestLag;
    }
  }

  const pitchClass =
    pitchHz > 0
      ? ((Math.round(12 * Math.log2(pitchHz / 440) + 69)) % 12 + 12) % 12
      : -1;

  // ─── Energy slope + novelty ───────────────────────────────────────────────
  const energySlope = state.energySmoothed - state.prevEnergySmoothed;
  state.prevEnergySmoothed = state.energySmoothed;
  const novelty = Math.max(0, Math.min(1, flux * 0.7 + Math.max(0, energySlope) * 2));

  return {
    frequencies,
    waveform,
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
  };
}