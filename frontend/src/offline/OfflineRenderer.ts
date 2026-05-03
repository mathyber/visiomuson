import type { EffectTransform } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { normalizeRenderRange } from '@shared/renderRange.js';

export interface OfflineRenderSettings {
  layers: Layer[];
  transform: EffectTransform;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  beatMinLevel: number;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  removeWatermark?: boolean;
  timelineMode?: boolean;
  renderStartSec?: number | null;
  renderEndSec?: number | null;
}

export interface OfflineRenderCallbacks {
  onProgress: (framesEncoded: number, totalFrames: number) => void;
  onComplete: (blob: Blob) => void;
  onError: (message: string) => void;
}

const TARGET_SR = 48_000;

const AVC_CODEC_CANDIDATES = [
  'avc1.42001E',
  'avc1.42001f',
  'avc1.4d001f',
  'avc1.640028',
] as const;

async function pickMp4ExportCodecs(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  audioChannels: number,
): Promise<{ useMp4: true; videoCodec: string } | { useMp4: false }> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') {
    return { useMp4: false };
  }
  const w = width % 2 === 0 ? width : width - 1;
  const h = height % 2 === 0 ? height : height - 1;

  let videoCodec: string | null = null;
  for (const codec of AVC_CODEC_CANDIDATES) {
    const { supported } = await VideoEncoder.isConfigSupported({
      codec,
      width: w,
      height: h,
      bitrate: videoBitrate,
      framerate: fps,
    });
    if (supported) {
      videoCodec = codec;
      break;
    }
  }
  if (!videoCodec) return { useMp4: false };

  const { supported: aacOk } = await AudioEncoder.isConfigSupported({
    codec: 'mp4a.40.2',
    numberOfChannels: audioChannels,
    sampleRate: TARGET_SR,
    bitrate: 192_000,
  });
  if (!aacOk) return { useMp4: false };

  return { useMp4: true, videoCodec };
}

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
  beatMinLevel: number,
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

    frames[i] = analyzeFrameFromSamples(frameSamples, buf.sampleRate, fps, 1, 0, state, beatMinLevel);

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
  source: File | AudioBuffer,
  settings: OfflineRenderSettings,
  cbs: OfflineRenderCallbacks,
): Promise<void> {
  try {
    if (typeof VideoEncoder === 'undefined') {
      cbs.onError('WebCodecs API not available. Use Chrome 94+ or Edge 94+.');
      return;
    }

    // 1. Decode audio (or reuse already-decoded buffer from the editor engine)
    let audioBuf: AudioBuffer;
    if (source instanceof AudioBuffer) {
      audioBuf = source;
    } else {
      const ab = await source.arrayBuffer();
      const tmpCtx = new AudioContext();
      audioBuf = await tmpCtx.decodeAudioData(ab);
      await tmpCtx.close();
    }

    // 2. Resample audio to 48kHz for Opus/AAC encoder + analysis parity with server
    const resampled = await resampleTo48k(audioBuf);

    // 3. Frame-by-frame audio analysis (shared implementation)
    const frameDataList = await analyzeFrames(resampled, settings.fps, settings.beatMinLevel);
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

    const evenW = settings.width % 2 === 0 ? settings.width : settings.width - 1;
    const evenH = settings.height % 2 === 0 ? settings.height : settings.height - 1;
    const mp4Codecs = await pickMp4ExportCodecs(
      evenW,
      evenH,
      settings.fps,
      settings.videoBitrate,
      resampled.numberOfChannels,
    );
    const exportFormat: 'mp4' | 'webm' = mp4Codecs.useMp4 ? 'mp4' : 'webm';

    // Wait for 'ready' (images + fonts loaded) before sending frames
    const workerReady = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const msg = e.data as
          | { type: 'ready' }
          | { type: 'progress'; framesEncoded: number; totalFrames: number }
          | { type: 'complete'; buffer: ArrayBuffer; format: 'mp4' | 'webm' }
          | { type: 'error'; message: string };

        if (msg.type === 'ready') {
          resolve();
        } else if (msg.type === 'progress') {
          cbs.onProgress(msg.framesEncoded, msg.totalFrames);
        } else if (msg.type === 'complete') {
          worker.terminate();
          const mime = msg.format === 'mp4' ? 'video/mp4' : 'video/webm';
          cbs.onComplete(new Blob([msg.buffer], { type: mime }));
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
        format: exportFormat,
        videoCodec: mp4Codecs.useMp4 ? mp4Codecs.videoCodec : undefined,
      },
      [offCanvas],
    );

    await workerReady;

    // 6. Pre-roll skipped frames to preserve stateful visuals and trail continuity.
    for (let absFrameIndex = 0; absFrameIndex < range.startFrame; absFrameIndex++) {
      worker.postMessage({
        type: 'preroll',
        currentTimeSec: absFrameIndex / settings.fps,
        audioData: frameDataList[absFrameIndex],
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
        audioData: frameDataList[absFrameIndex],
      });
      if (frameIndex % 120 === 119) await new Promise<void>(r => setTimeout(r, 0));
    }

  } catch (err) {
    cbs.onError(String(err));
  }
}
