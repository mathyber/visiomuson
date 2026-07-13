import type { Layer } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';
import { pickMp4ExportCodecs } from './OfflineRenderer.js';

export interface PreviewClipSettings {
  layers: Layer[];
  transform: EffectTransform;
  cropToDefaultRatio?: boolean;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  crossingDetectors?: CrossingConfig[];
  /** e.g. `16:9`, `9:16` — determines the clip's output shape. Defaults to `16:9`. */
  aspectRatio?: string;
}

const PREVIEW_FPS = 30;
const PREVIEW_DURATION_SEC = 4;
const PREVIEW_LONG_EDGE = 480;
const PREVIEW_BITRATE = 1_200_000;

function evenDim(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r - 1;
}

function computeDims(aspectRatio: string | undefined): { width: number; height: number } {
  const parts = (aspectRatio ?? '16:9').split(':').map(Number);
  const ok = parts.length === 2 && parts.every((n) => Number.isFinite(n) && n > 0);
  const rw = ok ? parts[0]! : 16;
  const rh = ok ? parts[1]! : 9;
  if (rw >= rh) {
    return { width: evenDim(PREVIEW_LONG_EDGE), height: evenDim(PREVIEW_LONG_EDGE * rh / rw) };
  }
  return { width: evenDim(PREVIEW_LONG_EDGE * rw / rh), height: evenDim(PREVIEW_LONG_EDGE) };
}

/**
 * Renders a short, silent, looping hover-preview clip for the demo catalog, driven by
 * the same synthetic fake-audio beat used for effect-picker previews — no real audio
 * decode, no audio track muxed in. Reuses the local WebCodecs export pipeline
 * (`OfflineRenderWorker`) in fake-audio mode, at much lower quality than a real export
 * since this only ever needs to fill a small hover-preview card.
 */
export async function generatePreviewClip(settings: PreviewClipSettings): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('WebCodecs API not available. Use Chrome 94+ or Edge 94+.');
  }

  const { width, height } = computeDims(settings.aspectRatio);
  const totalFrames = PREVIEW_FPS * PREVIEW_DURATION_SEC;

  // No audio track, so the AAC support probe is irrelevant here — only the video
  // codec matters for whether we can produce MP4 at all.
  const mp4Codecs = await pickMp4ExportCodecs(width, height, PREVIEW_FPS, PREVIEW_BITRATE, 1, /*checkAudio*/ false);
  const format: 'mp4' | 'webm' = mp4Codecs.useMp4 ? 'mp4' : 'webm';

  const offCanvas = new OffscreenCanvas(width, height);
  const worker = new OfflineRenderWorkerCtor();
  const emptyAudio = new Float32Array(0);

  return new Promise<Blob>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data as
        | { type: 'ready' }
        | { type: 'phase'; phase: string }
        | { type: 'progress' }
        | { type: 'preroll' }
        | { type: 'warning'; message: string }
        | { type: 'complete'; via: 'fs' | 'memory'; buffer?: ArrayBuffer; format: 'mp4' | 'webm' | 'gif' }
        | { type: 'cancelled' }
        | { type: 'error'; message: string };

      if (msg.type === 'complete') {
        worker.terminate();
        if (msg.buffer) {
          resolve(new Blob([msg.buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' }));
        } else {
          reject(new Error('Preview clip render completed without an output buffer'));
        }
        return;
      }
      if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
        return;
      }
      if (msg.type === 'cancelled') {
        worker.terminate();
        reject(new Error('Preview clip render was cancelled'));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'Worker error'));
    };

    worker.postMessage({
      type: 'init',
      canvas: offCanvas,
      width,
      height,
      fps: PREVIEW_FPS,
      startFrame: 0,
      totalFrames,
      useFakeAudio: true,
      audioLeft: emptyAudio,
      audioRight: emptyAudio,
      audioSampleRate: 48_000,
      audioChannels: 1,
      audioStartSample: 0,
      audioEndSample: 0,
      layers: settings.layers,
      transform: settings.transform,
      cropToDefaultRatio: settings.cropToDefaultRatio,
      backgroundColor: settings.backgroundColor,
      sensitivity: settings.sensitivity,
      smoothing: settings.smoothing,
      crossingDetectors: settings.crossingDetectors,
      removeWatermark: true,
      // Fake-audio previews always show every layer — the project's own timeline
      // windows are about the real track, not this synthetic 4s loop.
      timelineMode: false,
      videoBitrate: PREVIEW_BITRATE,
      format,
      encoderCodec: mp4Codecs.useMp4 ? mp4Codecs.encoderCodec : undefined,
      mp4MuxerCodec: mp4Codecs.useMp4 ? mp4Codecs.muxerCodec : undefined,
      fileHandle: null,
    }, [offCanvas]);
  });
}
