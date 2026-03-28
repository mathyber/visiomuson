import type { EffectTransform } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';

export interface OfflineRenderSettings {
  layers: Layer[];
  transform: EffectTransform;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  removeWatermark?: boolean;
}

export interface OfflineRenderCallbacks {
  onProgress: (framesEncoded: number, totalFrames: number) => void;
  onComplete: (blob: Blob) => void;
  onError: (message: string) => void;
}

// ── Beat detection ─────────────────────────────────────────────

const BEAT_HISTORY = 43;
const BEAT_THRESHOLD = 1.3;
const MIN_BEAT_GAP_MS = 250;
const ENERGY_SMOOTH_COEF = 0.92;

interface BeatState {
  history: Float32Array;
  idx: number;
  lastBeatMs: number;
  bpmHistory: number[];
  bpm: number;
  lastBeatStrength: number;
}

function makeBeatState(): BeatState {
  return {
    history: new Float32Array(BEAT_HISTORY),
    idx: 0,
    lastBeatMs: -Infinity,
    bpmHistory: [],
    bpm: 0,
    lastBeatStrength: 0,
  };
}

interface BeatResult {
  isBeat: boolean;
  bpm: number;
  beatStrength: number;
  timeSinceLastBeat: number;
  beatPhase: number;
}

function detectBeat(bass: number, simMs: number, s: BeatState): BeatResult {
  s.history[s.idx % BEAT_HISTORY] = bass;
  s.idx++;
  let avg = 0;
  for (let i = 0; i < BEAT_HISTORY; i++) avg += s.history[i];
  avg /= BEAT_HISTORY;
  const isBeat = bass > avg * BEAT_THRESHOLD && simMs - s.lastBeatMs > MIN_BEAT_GAP_MS;
  if (isBeat) {
    s.lastBeatStrength = Math.min(
      1,
      ((bass / Math.max(0.0001, avg)) - 1) / (BEAT_THRESHOLD - 1),
    );
    if (s.lastBeatMs > -Infinity) {
      const bpm = 60_000 / (simMs - s.lastBeatMs);
      if (bpm > 40 && bpm < 240) {
        s.bpmHistory.push(bpm);
        if (s.bpmHistory.length > 8) s.bpmHistory.shift();
        s.bpm = Math.round(s.bpmHistory.reduce((a, b) => a + b, 0) / s.bpmHistory.length);
      }
    }
    s.lastBeatMs = simMs;
  }
  const timeSinceLastBeat = s.lastBeatMs > -Infinity ? simMs - s.lastBeatMs : 999999;
  const beatIntervalMs = s.bpm > 0 ? 60_000 / s.bpm : 0;
  const beatPhase =
    beatIntervalMs > 0 && s.lastBeatMs > -Infinity
      ? (timeSinceLastBeat % beatIntervalMs) / beatIntervalMs
      : 0;
  return { isBeat, bpm: s.bpm, beatStrength: s.lastBeatStrength, timeSinceLastBeat, beatPhase };
}

// ── Pure-JS FFT (Cooley-Tukey radix-2, in-place) ──────────────

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  // Butterfly passes
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = -Math.PI / half;
    const wr0 = Math.cos(ang), wi0 = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      for (let k = 0; k < half; k++) {
        const u = i + k, v = u + half;
        const pr = re[v] * wr - im[v] * wi;
        const pi = re[v] * wi + im[v] * wr;
        re[v] = re[u] - pr; im[v] = im[u] - pi;
        re[u] += pr; im[u] += pi;
        const nwr = wr * wr0 - wi * wi0;
        wi = wr * wi0 + wi * wr0;
        wr = nwr;
      }
    }
  }
}

// ── Direct audio buffer analysis ──────────────────────────────

const FFT_SIZE = 2048;
const BINS = FFT_SIZE / 2;
const TARGET_SR = 48_000;

// Precompute Hann window
const HANN = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));

function bandAvg(data: Float32Array, lo: number, hi: number): number {
  const h = Math.min(hi, data.length);
  if (h <= lo) return 0;
  let s = 0;
  for (let i = lo; i < h; i++) s += data[i];
  return s / (h - lo);
}

function rmsVal(data: Float32Array): number {
  let s = 0;
  for (let i = 0; i < data.length; i++) s += data[i] * data[i];
  return Math.sqrt(s / data.length);
}

async function analyzeFrames(
  buf: AudioBuffer, fps: number, sensitivity: number, smoothing: number,
): Promise<AudioData[]> {
  const sr = buf.sampleRate;
  const total = Math.ceil(buf.duration * fps);
  const frames: AudioData[] = new Array(total);
  const beat = makeBeatState();

  const binHz = sr / FFT_SIZE;
  // Broad band boundaries
  const bassEnd       = Math.floor(250   / binHz);
  const midEnd        = Math.floor(4000  / binHz);
  // Narrow band boundaries
  const subBassEnd    = Math.floor(60    / binHz);
  const presenceStart = Math.floor(2000  / binHz);
  const presenceEnd   = Math.floor(5000  / binHz);
  const airStart      = Math.floor(10000 / binHz);
  const nch = buf.numberOfChannels;

  // Per-bin IIR smoothing state (matches AnalyserNode smoothingTimeConstant)
  const smoothedMag = new Float32Array(BINS);
  const prevSmoothedMag = new Float32Array(BINS);
  let isFirstFrame = true;
  let energySmoothed = 0;

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  for (let i = 0; i < total; i++) {
    const centerSample = Math.round((i + 0.5) / fps * sr);
    const start = centerSample - FFT_SIZE / 2;

    // Mix channels into re[], apply Hann window
    re.fill(0); im.fill(0);
    for (let ch = 0; ch < nch; ch++) {
      const samples = buf.getChannelData(ch);
      for (let k = 0; k < FFT_SIZE; k++) {
        const s = start + k;
        if (s >= 0 && s < samples.length) re[k] += samples[s] * HANN[k] / nch;
      }
    }

    fft(re, im);

    // Magnitude → dB → [0..1], apply IIR smoothing
    const frequencies = new Float32Array(BINS) as Float32Array<ArrayBuffer>;
    for (let b = 0; b < BINS; b++) {
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]) * 2 / FFT_SIZE;
      const db  = mag > 1e-10 ? 20 * Math.log10(mag) : -200;
      const norm = Math.max(0, (db + 100) / 100) * sensitivity;
      smoothedMag[b] = smoothedMag[b] * smoothing + norm * (1 - smoothing);
      frequencies[b] = smoothedMag[b];
    }

    const bass   = Math.min(1, bandAvg(frequencies, 0, bassEnd));
    const mid    = Math.min(1, bandAvg(frequencies, bassEnd, midEnd));
    const treble = Math.min(1, bandAvg(frequencies, midEnd, BINS));

    // Narrow bands
    const subBass  = Math.min(1, bandAvg(frequencies, 0, subBassEnd));
    const presence = Math.min(1, bandAvg(frequencies, presenceStart, presenceEnd));
    const air      = Math.min(1, bandAvg(frequencies, airStart, BINS));

    // Spectral centroid (0-1)
    let centroidNum = 0, centroidDen = 0;
    for (let b = 0; b < BINS; b++) {
      centroidNum += b * frequencies[b];
      centroidDen += frequencies[b];
    }
    const spectralCentroid = centroidDen > 0 ? (centroidNum / centroidDen) / (BINS - 1) : 0;

    // Spectral flux (0-1)
    let flux = 0;
    if (!isFirstFrame) {
      for (let b = 0; b < BINS; b++) {
        const diff = frequencies[b] - prevSmoothedMag[b];
        if (diff > 0) flux += diff;
      }
      flux = Math.min(1, (flux / BINS) * 20);
    }
    prevSmoothedMag.set(smoothedMag);
    isFirstFrame = false;

    // Waveform: raw mono samples around frame center
    const waveform = new Float32Array(BINS) as Float32Array<ArrayBuffer>;
    for (let ch = 0; ch < nch; ch++) {
      const samples = buf.getChannelData(ch);
      for (let k = 0; k < BINS; k++) {
        const s = centerSample - BINS / 2 + k;
        if (s >= 0 && s < samples.length) waveform[k] += samples[s] / nch;
      }
    }

    const energy = Math.min(1, rmsVal(waveform) * sensitivity);
    energySmoothed = energySmoothed * ENERGY_SMOOTH_COEF + energy * (1 - ENERGY_SMOOTH_COEF);

    const { isBeat, bpm, beatStrength, timeSinceLastBeat, beatPhase } =
      detectBeat(bass, (i / fps) * 1000, beat);

    frames[i] = {
      frequencies, waveform,
      bass, mid, treble,
      subBass, presence, air,
      spectralCentroid, spectralFlux: flux,
      energy, energySmoothed: Math.min(1, energySmoothed),
      isBeat, bpm,
      beatStrength, timeSinceLastBeat, beatPhase,
    };

    // Yield every 200 frames to keep the page responsive
    if (i % 200 === 199) await new Promise<void>(r => setTimeout(r, 0));
  }

  return frames;
}

async function resampleTo48k(buf: AudioBuffer): Promise<AudioBuffer> {
  if (buf.sampleRate === TARGET_SR) return buf;
  const len = Math.round(buf.duration * TARGET_SR);
  const ctx = new OfflineAudioContext(buf.numberOfChannels, len, TARGET_SR);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start(0);
  return ctx.startRendering();
}

// ── Main entry point ──────────────────────────────────────────

export async function startOfflineRender(
  file: File,
  settings: OfflineRenderSettings,
  cbs: OfflineRenderCallbacks,
): Promise<void> {
  try {
    if (typeof VideoEncoder === 'undefined') {
      cbs.onError('WebCodecs API not available. Use Chrome 94+ or Edge 94+.');
      return;
    }

    // 1. Decode audio
    const ab = await file.arrayBuffer();
    const tmpCtx = new AudioContext();
    const audioBuf = await tmpCtx.decodeAudioData(ab);
    await tmpCtx.close();

    // 2. Frame-by-frame audio analysis (pure JS FFT, deterministic)
    const frameDataList = await analyzeFrames(audioBuf, settings.fps, settings.sensitivity, settings.smoothing);

    // 3. Resample audio to 48kHz for Opus encoder
    const resampled = await resampleTo48k(audioBuf);
    const left  = resampled.getChannelData(0);
    const right  = resampled.numberOfChannels > 1 ? resampled.getChannelData(1) : left;

    // 4. Spawn worker
    const worker = new OfflineRenderWorkerCtor();

    // 5. Init worker
    const offCanvas = new OffscreenCanvas(settings.width, settings.height);

    // Wait for 'ready' (images + fonts loaded) before sending frames
    const workerReady = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const msg = e.data as
          | { type: 'ready' }
          | { type: 'progress'; framesEncoded: number; totalFrames: number }
          | { type: 'complete'; buffer: ArrayBuffer }
          | { type: 'error'; message: string };

        if (msg.type === 'ready') {
          resolve();
        } else if (msg.type === 'progress') {
          cbs.onProgress(msg.framesEncoded, msg.totalFrames);
        } else if (msg.type === 'complete') {
          worker.terminate();
          cbs.onComplete(new Blob([msg.buffer], { type: 'video/webm' }));
        } else {
          worker.terminate();
          reject(new Error(msg.message));
          cbs.onError(msg.message);
        }
      };
    });
    worker.onerror = (e) => cbs.onError(e.message ?? 'Worker error');

    worker.postMessage(
      {
        type: 'init',
        canvas: offCanvas,
        width: settings.width, height: settings.height,
        fps: settings.fps, totalFrames: frameDataList.length,
        videoBitrate: settings.videoBitrate,
        audioSampleRate: TARGET_SR,
        audioChannels: resampled.numberOfChannels,
        layers: settings.layers, transform: settings.transform,
        backgroundColor: settings.backgroundColor,
        removeWatermark: settings.removeWatermark ?? false,
      },
      [offCanvas],
    );

    await workerReady;

    // 6. Send audio PCM (transfer buffers to avoid copy)
    const leftCopy  = new Float32Array(left);
    const rightCopy = left === right ? leftCopy : new Float32Array(right);
    worker.postMessage(
      { type: 'audioPCM', left: leftCopy, right: rightCopy, sampleRate: TARGET_SR, numFrames: resampled.length },
      left === right ? [leftCopy.buffer] : [leftCopy.buffer, rightCopy.buffer],
    );

    // 7. Feed frames to worker
    for (let i = 0; i < frameDataList.length; i++) {
      worker.postMessage({ type: 'frame', frameIndex: i, audioData: frameDataList[i] });
      if (i % 120 === 119) await new Promise<void>(r => setTimeout(r, 0));
    }

  } catch (err) {
    cbs.onError(String(err));
  }
}
