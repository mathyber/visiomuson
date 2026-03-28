import { spawn } from 'child_process';
import { config } from '../config.js';

import type { AudioData } from '@shared/audioData.js';
export type { AudioData };

const FFT_SIZE = 2048;
const BEAT_HISTORY = 43;
const BEAT_THRESHOLD = 1.3;
const MIN_BEAT_GAP_MS = 250;
// Minimum normalised kick-band spectral flux to confirm a beat.
// Filters out sustained bass lines that trip the energy threshold without a real onset.
const KICK_FLUX_GATE = 0.2;
const ENERGY_SMOOTH_COEF = 0.92;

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

function hannWindow(i: number, n: number): number {
  return 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
}

function rmsVal(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Analyze raw mono PCM audio and return one AudioData per video frame.
 */
export function analyzeAudio(
  audioData: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
): AudioData[] {
  const totalFrames = Math.ceil((audioData.length / sampleRate) * fps);
  const results: AudioData[] = [];

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const smoothedMag = new Float32Array(FFT_SIZE / 2);
  const prevSmoothedMag = new Float32Array(FFT_SIZE / 2);

  const binHz = sampleRate / FFT_SIZE;
  const BINS = FFT_SIZE / 2;

  // Broad band boundaries
  const bassEnd     = Math.floor(250   / binHz);
  const midEnd      = Math.floor(4000  / binHz);
  // Narrow band boundaries
  const subBassEnd    = Math.floor(60    / binHz);
  const presenceStart = Math.floor(2000  / binHz);
  const presenceEnd   = Math.floor(5000  / binHz);
  const airStart      = Math.floor(10000 / binHz);

  // Kick-band boundaries for flux-based beat gating
  const kickStart = Math.floor(40  / binHz);
  const kickEnd   = Math.ceil(120  / binHz);

  // Beat detection state
  const energyHistory: number[] = [];
  let lastBeatTime = -MIN_BEAT_GAP_MS;
  let estimatedBpm = 0;
  const beatTimes: number[] = [];
  let lastBeatStrength = 0;

  // Derived field state
  let energySmoothed = 0;
  let isFirstFrame = true;

  for (let i = 0; i < totalFrames; i++) {
    const frameTimeMs = (i / fps) * 1000;
    const centerSample = Math.round(((i + 0.5) / fps) * sampleRate);

    // Extract windowed samples for FFT
    for (let k = 0; k < FFT_SIZE; k++) {
      const sampleIdx = centerSample - FFT_SIZE / 2 + k;
      const sample =
        sampleIdx >= 0 && sampleIdx < audioData.length ? audioData[sampleIdx] : 0;
      re[k] = sample * hannWindow(k, FFT_SIZE);
      im[k] = 0;
    }

    fft(re, im);

    // Compute magnitude, normalize, apply sensitivity and smoothing
    for (let b = 0; b < FFT_SIZE / 2; b++) {
      const mag = (Math.sqrt(re[b] * re[b] + im[b] * im[b]) * 2) / FFT_SIZE;
      const db = 20 * Math.log10(Math.max(mag, 1e-10));
      const norm = Math.max(0, (db + 100) / 100) * sensitivity;
      smoothedMag[b] = smoothedMag[b] * smoothing + norm * (1 - smoothing);
    }

    // Broad band averages
    let bassSum = 0;
    for (let b = 0; b < bassEnd; b++) bassSum += smoothedMag[b];
    const bass = bassEnd > 0 ? bassSum / bassEnd : 0;

    let midSum = 0;
    for (let b = bassEnd; b < midEnd; b++) midSum += smoothedMag[b];
    const mid = midEnd > bassEnd ? midSum / (midEnd - bassEnd) : 0;

    const trebleBins = BINS - midEnd;
    let trebleSum = 0;
    for (let b = midEnd; b < BINS; b++) trebleSum += smoothedMag[b];
    const treble = trebleBins > 0 ? trebleSum / trebleBins : 0;

    // Narrow band averages
    let subBassSum = 0;
    for (let b = 0; b < subBassEnd; b++) subBassSum += smoothedMag[b];
    const subBass = subBassEnd > 0 ? subBassSum / subBassEnd : 0;

    let presenceSum = 0;
    for (let b = presenceStart; b < presenceEnd && b < BINS; b++) presenceSum += smoothedMag[b];
    const presenceBins = Math.min(presenceEnd, BINS) - presenceStart;
    const presence = presenceBins > 0 ? presenceSum / presenceBins : 0;

    let airSum = 0;
    for (let b = airStart; b < BINS; b++) airSum += smoothedMag[b];
    const airBins = BINS - airStart;
    const air = airBins > 0 ? airSum / airBins : 0;

    // Spectral centroid (0-1)
    let centroidNum = 0, centroidDen = 0;
    for (let b = 0; b < BINS; b++) {
      centroidNum += b * smoothedMag[b];
      centroidDen += smoothedMag[b];
    }
    const spectralCentroid = centroidDen > 0 ? (centroidNum / centroidDen) / (BINS - 1) : 0;

    // Spectral flux (0-1): positive spectrum change vs previous frame
    let flux = 0;
    let kickFlux = 0;
    if (!isFirstFrame) {
      for (let b = 0; b < BINS; b++) {
        const diff = smoothedMag[b] - prevSmoothedMag[b];
        if (diff > 0) flux += diff;
      }
      flux = Math.min(1, (flux / BINS) * 20);

      // Kick-band flux: narrow onset detector used to gate beat detection.
      const kEnd = Math.min(kickEnd, BINS);
      const kBins = Math.max(1, kEnd - kickStart);
      let kickFluxSum = 0;
      for (let b = kickStart; b < kEnd; b++) {
        const diff = smoothedMag[b] - prevSmoothedMag[b];
        if (diff > 0) kickFluxSum += diff;
      }
      kickFlux = Math.min(1, (kickFluxSum / kBins) * 5);
    }
    prevSmoothedMag.set(smoothedMag);
    isFirstFrame = false;

    // Waveform: raw samples around center
    const waveformSize = Math.min(2048, audioData.length);
    const waveform = new Float32Array(waveformSize);
    for (let k = 0; k < waveformSize; k++) {
      const sampleIdx = centerSample - waveformSize / 2 + k;
      waveform[k] =
        sampleIdx >= 0 && sampleIdx < audioData.length ? audioData[sampleIdx] : 0;
    }

    const energy = rmsVal(waveform) * sensitivity;
    energySmoothed = energySmoothed * ENERGY_SMOOTH_COEF + energy * (1 - ENERGY_SMOOTH_COEF);

    // Beat detection
    energyHistory.push(energy);
    if (energyHistory.length > BEAT_HISTORY) energyHistory.shift();

    let avgEnergy = 0;
    for (const e of energyHistory) avgEnergy += e;
    avgEnergy /= energyHistory.length;

    const gapOk = frameTimeMs - lastBeatTime >= MIN_BEAT_GAP_MS;
    const isBeat = energyHistory.length >= BEAT_HISTORY &&
      energy > avgEnergy * BEAT_THRESHOLD &&
      kickFlux >= KICK_FLUX_GATE &&
      gapOk;

    if (isBeat) {
      lastBeatStrength = Math.min(
        1,
        ((energy / Math.max(0.0001, avgEnergy)) - 1) / (BEAT_THRESHOLD - 1),
      );
      lastBeatTime = frameTimeMs;
      beatTimes.push(frameTimeMs);

      // Estimate BPM from last few beat intervals
      if (beatTimes.length >= 4) {
        const recent = beatTimes.slice(-8);
        let intervalSum = 0;
        for (let b = 1; b < recent.length; b++) {
          intervalSum += recent[b] - recent[b - 1];
        }
        const avgInterval = intervalSum / (recent.length - 1);
        if (avgInterval > 0) {
          estimatedBpm = Math.round(60000 / avgInterval);
        }
      }
    }

    const timeSinceLastBeat = lastBeatTime >= 0 ? frameTimeMs - lastBeatTime : 999999;
    const beatIntervalMs = estimatedBpm > 0 ? 60000 / estimatedBpm : 0;
    const beatPhase =
      beatIntervalMs > 0 && lastBeatTime >= 0
        ? (timeSinceLastBeat % beatIntervalMs) / beatIntervalMs
        : 0;

    results.push({
      frequencies: smoothedMag.slice(0, BINS),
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
      energySmoothed: Math.min(1, energySmoothed),
      isBeat,
      bpm: estimatedBpm,
      beatStrength: lastBeatStrength,
      timeSinceLastBeat,
      beatPhase,
      deltaTime: 1 / fps,
    });
  }

  return results;
}

/**
 * Decode an audio file to raw mono f32le PCM at 48kHz using ffmpeg.
 */
export async function decodeAudioFile(
  filePath: string,
): Promise<{ pcm: Float32Array; sampleRate: number; duration: number }> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(config.ffmpegPath, [
      '-i', filePath,
      '-ac', '1',
      '-ar', '48000',
      '-f', 'f32le',
      'pipe:1',
    ]);

    const chunks: Buffer[] = [];

    ffmpeg.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    ffmpeg.stderr.on('data', () => {
      // Suppress ffmpeg stderr — it's mostly informational
    });

    ffmpeg.on('error', (err) => {
      reject(new Error(`FFmpeg spawn error: ${err.message}`));
    });

    ffmpeg.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${code}`));
        return;
      }

      const buffer = Buffer.concat(chunks);
      // Each f32le sample is 4 bytes
      const pcm = new Float32Array(
        buffer.buffer,
        buffer.byteOffset,
        buffer.byteLength / 4,
      );

      const sampleRate = 48000;
      const duration = pcm.length / sampleRate;

      resolve({ pcm, sampleRate, duration });
    });
  });
}
