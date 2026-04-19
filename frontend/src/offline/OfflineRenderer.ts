import type { EffectTransform } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { normalizeRenderRange } from '@shared/renderRange.js';
import type { AudioAnalysisTimeline, EssentiaAudioAnalysisTimeline } from '@shared/audioTimelineAnalysis.js';
import { attachTimelineAnalysisSources } from '@shared/audioTimelineAdapter.js';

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
  timelineMode?: boolean;
  audioAnalysisTimeline?: AudioAnalysisTimeline | null;
  essentiaAudioAnalysisTimeline?: EssentiaAudioAnalysisTimeline | null;
  renderStartSec?: number | null;
  renderEndSec?: number | null;
}

export interface OfflineRenderCallbacks {
  onProgress: (framesEncoded: number, totalFrames: number) => void;
  onComplete: (blob: Blob) => void;
  onError: (message: string) => void;
}

const TARGET_SR = 48_000;

function mixToMono(buf: AudioBuffer): Float32Array {
  const mono = new Float32Array(buf.length);
  const nch = buf.numberOfChannels;
  for (let ch = 0; ch < nch; ch++) {
    const samples = buf.getChannelData(ch);
    for (let i = 0; i < samples.length; i++) {
      mono[i] += samples[i] / nch;
    }
  }
  return mono;
}

async function analyzeFrames(
  buf: AudioBuffer,
  fps: number,
): Promise<AudioData[]> {
  const mono = mixToMono(buf);
  const total = Math.ceil((mono.length / buf.sampleRate) * fps);
  const frames: AudioData[] = new Array(total);
  const state = createAnalyzerState();
  const frameSamples = new Float32Array(FFT_SIZE);

  for (let i = 0; i < total; i++) {
    const centerSample = Math.round(((i + 0.5) / fps) * buf.sampleRate);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < mono.length ? mono[idx] : 0;
    }

    frames[i] = analyzeFrameFromSamples(frameSamples, buf.sampleRate, fps, 1, 0, state);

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

    // 2. Resample audio to 48kHz for Opus encoder + analysis parity with server
    const resampled = await resampleTo48k(audioBuf);

    // 3. Frame-by-frame audio analysis (shared implementation)
    const frameDataList = await analyzeFrames(resampled, settings.fps);
    const range = normalizeRenderRange({
      requestedStartSec: settings.renderStartSec,
      requestedEndSec: settings.renderEndSec,
      durationSec: resampled.duration,
      fps: settings.fps,
    });
    if (!range) {
      cbs.onError('Invalid export range');
      return;
    }

    const left = resampled.getChannelData(0);
    const right = resampled.numberOfChannels > 1 ? resampled.getChannelData(1) : left;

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
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        totalFrames: range.totalFrames,
        videoBitrate: settings.videoBitrate,
        audioSampleRate: TARGET_SR,
        audioChannels: resampled.numberOfChannels,
        layers: settings.layers,
        transform: settings.transform,
        backgroundColor: settings.backgroundColor,
        sensitivity: settings.sensitivity,
        smoothing: settings.smoothing,
        removeWatermark: settings.removeWatermark ?? false,
        timelineMode: settings.timelineMode ?? false,
      },
      [offCanvas],
    );

    await workerReady;

    // 6. Pre-roll skipped frames to preserve stateful visuals and trail continuity.
    for (let absFrameIndex = 0; absFrameIndex < range.startFrame; absFrameIndex++) {
      worker.postMessage({
        type: 'preroll',
        currentTimeSec: absFrameIndex / settings.fps,
        audioData: attachTimelineAnalysisSources(frameDataList[absFrameIndex], absFrameIndex / settings.fps, {
          meyda: settings.audioAnalysisTimeline,
          essentia: settings.essentiaAudioAnalysisTimeline,
        }),
      });
      if (absFrameIndex % 120 === 119) await new Promise<void>(r => setTimeout(r, 0));
    }

    // 7. Send audio PCM (transfer buffers to avoid copy)
    const audioStartSample = Math.max(0, Math.min(resampled.length, Math.round(range.startSec * TARGET_SR)));
    const audioEndSample = Math.max(audioStartSample, Math.min(resampled.length, Math.round(range.endSec * TARGET_SR)));
    const leftCopy = new Float32Array(left.slice(audioStartSample, audioEndSample));
    const rightCopy = left === right ? leftCopy : new Float32Array(right.slice(audioStartSample, audioEndSample));
    worker.postMessage(
      { type: 'audioPCM', left: leftCopy, right: rightCopy, sampleRate: TARGET_SR, numFrames: audioEndSample - audioStartSample },
      left === right ? [leftCopy.buffer] : [leftCopy.buffer, rightCopy.buffer],
    );

    // 8. Feed output frames to worker
    for (let absFrameIndex = range.startFrame; absFrameIndex < range.endFrame; absFrameIndex++) {
      const frameIndex = absFrameIndex - range.startFrame;
      worker.postMessage({
        type: 'frame',
        frameIndex,
        currentTimeSec: absFrameIndex / settings.fps,
        audioData: attachTimelineAnalysisSources(frameDataList[absFrameIndex], absFrameIndex / settings.fps, {
          meyda: settings.audioAnalysisTimeline,
          essentia: settings.essentiaAudioAnalysisTimeline,
        }),
      });
      if (frameIndex % 120 === 119) await new Promise<void>(r => setTimeout(r, 0));
    }

  } catch (err) {
    cbs.onError(String(err));
  }
}
