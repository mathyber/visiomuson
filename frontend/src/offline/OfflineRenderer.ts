import type { EffectTransform } from '../visualizer/transform.js';
import type { Layer } from '../api/client.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';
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
  /** Suggested filename for the output (used for OPFS scratch file). */
  outputFileName?: string;
}

export type OfflineRenderPhase =
  | 'preparing'
  | 'preroll'
  | 'rendering'
  | 'audio'
  | 'finalizing';

export interface OfflineRenderProgress {
  framesEncoded: number;
  totalFrames: number;
  phase: OfflineRenderPhase;
  /** Estimated time-to-completion in seconds, when computable. */
  etaSec?: number;
}

export interface OfflineRenderCallbacks {
  onProgress: (progress: OfflineRenderProgress) => void;
  onComplete: (blob: Blob) => void;
  onError: (message: string) => void;
  onCancelled?: () => void;
}

export interface OfflineRenderHandle {
  cancel: () => void;
}

const TARGET_SR = 48_000;
const OPFS_FILE_PREFIX = '__offline_export_';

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

async function tryOpenOpfsHandle(
  fileName: string,
): Promise<{ handle: FileSystemFileHandle; root: FileSystemDirectoryHandle } | null> {
  try {
    const storage: { getDirectory?: () => Promise<FileSystemDirectoryHandle> } | undefined =
      (navigator as unknown as { storage?: { getDirectory?: () => Promise<FileSystemDirectoryHandle> } }).storage;
    if (!storage || typeof storage.getDirectory !== 'function') return null;
    const root = await storage.getDirectory();
    // Best-effort cleanup of any stale file with the same name (defensive).
    try { await root.removeEntry(fileName); } catch { /* ignore */ }
    const handle = await root.getFileHandle(fileName, { create: true });
    return { handle, root };
  } catch {
    return null;
  }
}

async function deleteOpfsFile(root: FileSystemDirectoryHandle, fileName: string): Promise<void> {
  try { await root.removeEntry(fileName); } catch { /* best-effort */ }
}

export async function startOfflineRender(
  source: File | AudioBuffer,
  settings: OfflineRenderSettings,
  cbs: OfflineRenderCallbacks,
): Promise<OfflineRenderHandle> {
  const cancelHandle: OfflineRenderHandle = { cancel: () => { /* replaced below once worker is up */ } };

  void runOfflineRender(source, settings, cbs, cancelHandle).catch((err) => {
    cbs.onError(err instanceof Error ? err.message : String(err));
  });

  return cancelHandle;
}

async function runOfflineRender(
  source: File | AudioBuffer,
  settings: OfflineRenderSettings,
  cbs: OfflineRenderCallbacks,
  cancelHandle: OfflineRenderHandle,
): Promise<void> {
  let cancelledBeforeWorker = false;
  cancelHandle.cancel = () => { cancelledBeforeWorker = true; };

  if (typeof VideoEncoder === 'undefined') {
    cbs.onError('WebCodecs API not available. Use Chrome 94+ or Edge 94+.');
    return;
  }

  cbs.onProgress({ framesEncoded: 0, totalFrames: 0, phase: 'preparing' });

  // 1. Decode + resample audio (off-thread inside the browser audio engine,
  //    does NOT block the UI noticeably even for long tracks).
  let audioBuf: AudioBuffer;
  if (source instanceof AudioBuffer) {
    audioBuf = source;
  } else {
    const ab = await source.arrayBuffer();
    const tmpCtx = new AudioContext();
    audioBuf = await tmpCtx.decodeAudioData(ab);
    await tmpCtx.close();
  }
  if (cancelledBeforeWorker) { cbs.onCancelled?.(); return; }

  const resampled = await resampleTo48k(audioBuf);
  if (cancelledBeforeWorker) { cbs.onCancelled?.(); return; }

  // Extract Float32Array channels as transferables (slice creates a fresh copy
  // so transferring the buffer doesn't detach the underlying AudioBuffer).
  const leftSrc = resampled.getChannelData(0);
  const rightSrc = resampled.numberOfChannels > 1 ? resampled.getChannelData(1) : leftSrc;
  const audioLeft = new Float32Array(leftSrc.slice(0));
  const audioRight = leftSrc === rightSrc ? audioLeft : new Float32Array(rightSrc.slice(0));
  const audioChannels = leftSrc === rightSrc ? 1 : 2;

  // 2. Compute export range.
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
  const audioStartSample = Math.max(0, Math.min(resampled.length, Math.round(range.startSec * TARGET_SR)));
  const audioEndSample = Math.max(audioStartSample, Math.min(resampled.length, Math.round(range.endSec * TARGET_SR)));

  // 3. Pick output codecs.
  const evenW = settings.width % 2 === 0 ? settings.width : settings.width - 1;
  const evenH = settings.height % 2 === 0 ? settings.height : settings.height - 1;
  const mp4Codecs = await pickMp4ExportCodecs(
    evenW,
    evenH,
    settings.fps,
    settings.videoBitrate,
    Math.max(1, audioChannels),
  );
  const exportFormat: 'mp4' | 'webm' = mp4Codecs.useMp4 ? 'mp4' : 'webm';

  // 4. Try to open an OPFS streaming target. If unavailable, fall back to
  //    in-memory ArrayBufferTarget (only safe for short tracks / small outputs).
  //    NOTE: We hand the FileSystemFileHandle (cloneable) to the worker.
  //    The writable stream is opened *inside* the worker because
  //    FileSystemWritableFileStream is neither structured-cloneable nor
  //    reliably transferable across workers in current browsers.
  const ext = exportFormat;
  const opfsFileName = `${OPFS_FILE_PREFIX}${Date.now()}.${ext}`;
  const opfs = await tryOpenOpfsHandle(opfsFileName);
  if (cancelledBeforeWorker) {
    if (opfs) await deleteOpfsFile(opfs.root, opfsFileName);
    cbs.onCancelled?.();
    return;
  }

  // 5. Spawn worker.
  const offCanvas = new OffscreenCanvas(settings.width, settings.height);
  const worker = new OfflineRenderWorkerCtor();

  // Update cancel handle to forward to the live worker.
  let cancelRequested = cancelledBeforeWorker;
  let cleanedUp = false;
  const cleanup = async (deleteOpfs: boolean) => {
    if (cleanedUp) return;
    cleanedUp = true;
    try { worker.terminate(); } catch { /* ignore */ }
    if (opfs && deleteOpfs) await deleteOpfsFile(opfs.root, opfsFileName);
  };
  cancelHandle.cancel = () => {
    if (cancelRequested) return;
    cancelRequested = true;
    try { worker.postMessage({ type: 'cancel' }); } catch { /* ignore */ }
    // If worker doesn't reply within 5s, force-kill so UI isn't stuck.
    setTimeout(() => {
      void cleanup(true).then(() => cbs.onCancelled?.());
    }, 5000);
  };

  // Progress / ETA tracking.
  const startTimeMs = performance.now();
  let currentPhase: OfflineRenderPhase = 'preparing';
  const handleProgress = (framesEncoded: number, total: number) => {
    let etaSec: number | undefined;
    const elapsedMs = performance.now() - startTimeMs;
    if (framesEncoded > 0 && total > 0 && elapsedMs > 1000) {
      const fpsActual = framesEncoded / (elapsedMs / 1000);
      if (fpsActual > 0) {
        etaSec = (total - framesEncoded) / fpsActual;
      }
    }
    cbs.onProgress({ framesEncoded, totalFrames: total, phase: currentPhase, etaSec });
  };

  const completeFromBuffer = (buffer: ArrayBuffer, format: 'mp4' | 'webm') => {
    const mime = format === 'mp4' ? 'video/mp4' : 'video/webm';
    cbs.onComplete(new Blob([buffer], { type: mime }));
  };

  const completeFromOpfs = async (format: 'mp4' | 'webm') => {
    if (!opfs) {
      cbs.onError('OPFS handle missing');
      return;
    }
    try {
      const file = await opfs.handle.getFile();
      const mime = format === 'mp4' ? 'video/mp4' : 'video/webm';
      // `File extends Blob`. Wrap to ensure correct mime in the download URL.
      const blob = file.type === mime ? file : new Blob([file], { type: mime });
      cbs.onComplete(blob);
      // Schedule cleanup AFTER the user has had time to download.
      // 5 minutes is a balance between giving the browser time to read the
      // file lazily and not leaving stale data forever.
      setTimeout(() => { void deleteOpfsFile(opfs.root, opfsFileName); }, 5 * 60_000);
    } catch (err) {
      cbs.onError(`Failed to read OPFS output: ${err}`);
    }
  };

  worker.onmessage = (e: MessageEvent) => {
    const msg = e.data as
      | { type: 'ready' }
      | { type: 'phase'; phase: OfflineRenderPhase; total?: number }
      | { type: 'progress'; framesEncoded: number; totalFrames: number }
      | { type: 'preroll'; framesPrerolled: number; totalPreroll: number }
      | { type: 'warning'; message: string }
      | { type: 'complete'; via: 'fs' | 'memory'; buffer?: ArrayBuffer; format: 'mp4' | 'webm' }
      | { type: 'cancelled' }
      | { type: 'error'; message: string };

    if (msg.type === 'ready') {
      // Worker has loaded fonts/images and is about to start the render loop.
      return;
    }
    if (msg.type === 'phase') {
      currentPhase = msg.phase;
      if (msg.phase === 'audio' || msg.phase === 'finalizing') {
        // Surface zero-progress update so the UI can show "Finalizing…" etc.
        handleProgress(range.totalFrames, range.totalFrames);
      }
      return;
    }
    if (msg.type === 'preroll') {
      cbs.onProgress({
        framesEncoded: msg.framesPrerolled,
        totalFrames: msg.totalPreroll,
        phase: 'preroll',
      });
      return;
    }
    if (msg.type === 'warning') {
      // Non-fatal — surface to console so issues like OPFS being unavailable
      // are visible during testing without aborting the render.
      // eslint-disable-next-line no-console
      console.warn('[OfflineRenderer]', msg.message);
      return;
    }
    if (msg.type === 'progress') {
      handleProgress(msg.framesEncoded, msg.totalFrames);
      return;
    }
    if (msg.type === 'complete') {
      void (async () => {
        if (msg.via === 'fs') {
          await completeFromOpfs(msg.format);
        } else if (msg.buffer) {
          completeFromBuffer(msg.buffer, msg.format);
        } else {
          cbs.onError('Worker completed without buffer');
        }
        await cleanup(/* deleteOpfs */ false);
      })();
      return;
    }
    if (msg.type === 'cancelled') {
      void cleanup(true).then(() => cbs.onCancelled?.());
      return;
    }
    if (msg.type === 'error') {
      void cleanup(true).then(() => cbs.onError(msg.message));
      return;
    }
  };
  worker.onerror = (e) => {
    void cleanup(true).then(() => cbs.onError(e.message ?? 'Worker error'));
  };

  // Ship the init message with all transferables.
  const transfer: Transferable[] = [offCanvas, audioLeft.buffer];
  if (audioLeft !== audioRight) transfer.push(audioRight.buffer);

  worker.postMessage(
    {
      type: 'init',
      canvas: offCanvas,
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      startFrame: range.startFrame,
      totalFrames: range.totalFrames,
      audioLeft,
      audioRight,
      audioSampleRate: TARGET_SR,
      audioChannels: Math.max(1, audioChannels),
      audioStartSample,
      audioEndSample,
      beatMinLevel: settings.beatMinLevel,
      layers: settings.layers,
      transform: settings.transform,
      backgroundColor: settings.backgroundColor,
      sensitivity: settings.sensitivity,
      smoothing: settings.smoothing,
      removeWatermark: settings.removeWatermark ?? false,
      timelineMode: settings.timelineMode ?? false,
      videoBitrate: settings.videoBitrate,
      format: exportFormat,
      videoCodec: mp4Codecs.useMp4 ? mp4Codecs.videoCodec : undefined,
      fileHandle: opfs?.handle ?? null,
    },
    transfer,
  );

  // If cancellation was requested before init reached the worker, push the
  // cancel message right after init.
  if (cancelRequested) {
    try { worker.postMessage({ type: 'cancel' }); } catch { /* ignore */ }
  }
}
