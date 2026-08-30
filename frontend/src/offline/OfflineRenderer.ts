import type { EffectTransform } from '../visualizer/transform.js';
import type { Layer, ProcessorChainFields } from '../api/client.js';
import OfflineRenderWorkerCtor from './OfflineRenderWorker?worker';
import { normalizeRenderRange } from '@shared/renderRange.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';

export interface OfflineRenderSettings {
  layers: Layer[];
  transform: EffectTransform;
  processing?: ProcessorChainFields;
  cropToDefaultRatio?: boolean;
  backgroundColor: string;
  sensitivity: number;
  smoothing: number;
  crossingDetectors?: import('@shared/audioDefaults.js').CrossingConfig[];
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  /**
   * Export as an animated GIF with a transparent background instead of
   * mp4/webm. No audio track; the project background is skipped entirely
   * (canvas alpha drives GIF transparency) rather than color-keyed.
   */
  exportAsGif?: boolean;
  removeWatermark?: boolean;
  timelineMode?: boolean;
  /**
   * When the export range starts partway through the track, effects/spectrum styles/3D
   * scenes with real per-frame state (particles, rotation, physics) normally still need
   * every skipped frame simulated so they look exactly as in a full render — see
   * `layerNeedsFullVisualPreroll` in OfflineRenderWorker.ts. That's the expensive case this
   * flag controls: off (default) always uses the cheap bounded preroll window, even for such
   * layers, trading a "colder" start for a much faster export; on restores full-accuracy preroll.
   */
  accuratePreroll?: boolean;
  renderStartSec?: number | null;
  renderEndSec?: number | null;
  /** Suggested filename for the output (used for OPFS scratch file). */
  outputFileName?: string;
  /**
   * Optional file handle obtained from `window.showSaveFilePicker()`.
   * When provided, the worker writes directly to the user-selected file —
   * no OPFS scratch copy, no in-memory blob, no auto-download step. After
   * `onComplete` fires the file is already in place.
   */
  userOutputHandle?: FileSystemFileHandle | null;
  /** Display name corresponding to `userOutputHandle` (for the toast). */
  userOutputName?: string;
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

/**
 * `kind: 'download'` — caller should trigger a browser download (OPFS-buffered
 * or in-memory blob). `kind: 'saved'` — file is already on disk at the location
 * the user chose via `showSaveFilePicker()`; nothing else to do.
 */
export type OfflineRenderResult =
  | { kind: 'download'; blob: Blob; mime: string }
  | { kind: 'saved'; fileName: string };

export interface OfflineRenderCallbacks {
  onProgress: (progress: OfflineRenderProgress) => void;
  onComplete: (result: OfflineRenderResult) => void;
  onError: (message: string) => void;
  onCancelled?: () => void;
  /** Non-fatal warning surfaced to the UI (e.g. low disk space). */
  onWarning?: (message: string) => void;
}

export interface OfflineRenderHandle {
  cancel: () => void;
}

const TARGET_SR = 48_000;
const OPFS_FILE_PREFIX = '__offline_export_';

/** True when the browser exposes the File System Access save-picker API. */
export function isShowSaveFilePickerSupported(): boolean {
  return typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === 'function';
}

export interface SaveAsResult {
  handle: FileSystemFileHandle;
  fileName: string;
}

/**
 * Open the native save dialog and return a `FileSystemFileHandle` ready for
 * direct streaming write. Returns `null` when the user cancels the dialog or
 * the API is unavailable. Throws on permission errors.
 */
export async function pickSaveLocation(
  suggestedName: string,
  format: 'mp4' | 'webm' | 'gif',
): Promise<SaveAsResult | null> {
  if (!isShowSaveFilePickerSupported()) return null;
  const ext = format;
  const mime = format === 'mp4' ? 'video/mp4' : format === 'webm' ? 'video/webm' : 'image/gif';
  try {
    const handle: FileSystemFileHandle = await (window as unknown as {
      showSaveFilePicker: (opts: {
        suggestedName?: string;
        types?: Array<{ description?: string; accept: Record<string, string[]> }>;
      }) => Promise<FileSystemFileHandle>;
    }).showSaveFilePicker({
      suggestedName,
      types: [{ description: format === 'gif' ? 'GIF Image' : 'Video', accept: { [mime]: [`.${ext}`] } }],
    });
    return { handle, fileName: handle.name ?? suggestedName };
  } catch (err) {
    // AbortError = user cancelled. Treat as "no, just use default flow".
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}

/**
 * H.264 (AVC) codec strings, from highest profile/level to lowest.
 * Each level caps the max width × height × framerate the encoder will accept.
 * We probe from highest to lowest so the broadest-capable codec wins for
 * heavy configurations (4K@120 needs Level 5.2, 1080p@60 needs Level 4.2,
 * etc.) while still falling back to baseline for weak hardware.
 */
const AVC_CODEC_CANDIDATES = [
  'avc1.640034', // High @ Level 5.2 — 4K@120 / 4K@60
  'avc1.640033', // High @ Level 5.1 — 4K@30 / 1080p@120
  'avc1.640032', // High @ Level 5.0
  'avc1.64002a', // High @ Level 4.2 — 1080p@60
  'avc1.640028', // High @ Level 4.0 — 1080p@30
  'avc1.4d001f', // Main @ Level 3.1 — 720p@30
  'avc1.42001f', // Baseline @ Level 3.1
  'avc1.42001E', // Baseline @ Level 3.0
] as const;

/** HEVC (H.265) codec strings — Main profile, ascending level. */
const HEVC_CODEC_CANDIDATES = [
  'hvc1.1.6.L156.B0', // Main @ Level 5.2 — 4K@120
  'hvc1.1.6.L153.B0', // Main @ Level 5.1 — 4K@60
  'hvc1.1.6.L150.B0', // Main @ Level 5.0
  'hvc1.1.6.L120.B0', // Main @ Level 4.0 — 1080p
  'hvc1.1.6.L93.B0',  // Main @ Level 3.1 — 720p
] as const;

/**
 * AV1 codec strings — Main profile, 8-bit. Levels chosen to roughly mirror
 * AVC equivalents (4.0 ≈ 1080p, 5.1 ≈ 4K@60, 5.3 ≈ 4K@120).
 */
const AV1_CODEC_CANDIDATES = [
  'av01.0.13M.08', // Level 5.1 — 4K@60+
  'av01.0.08M.08', // Level 4.0 — 1080p@60
  'av01.0.04M.08', // Level 2.0 — 720p
] as const;

export type Mp4VideoCodec = 'avc' | 'hevc' | 'av1';

async function probeVideoCodec(
  candidates: readonly string[],
  w: number,
  h: number,
  fps: number,
  videoBitrate: number,
): Promise<string | null> {
  for (const codec of candidates) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({
        codec,
        width: w,
        height: h,
        bitrate: videoBitrate,
        framerate: fps,
      });
      if (supported) return codec;
    } catch {
      // isConfigSupported can throw on malformed codec strings on some browsers
      // — just move on to the next candidate.
    }
  }
  return null;
}

/**
 * Predict the output container format ('mp4' or 'webm') without spawning a
 * worker. Use this from the UI to e.g. pick the right file extension for
 * `showSaveFilePicker()` before starting the render.
 *
 * The probe is cheap (a few synchronous-ish `isConfigSupported` calls) and
 * its result is cached for the session per (w, h, fps, bitrate, channels).
 */
export async function probeExportFormat(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  audioChannels: number,
): Promise<'mp4' | 'webm'> {
  const codecs = await pickMp4ExportCodecs(width, height, fps, videoBitrate, audioChannels);
  return codecs.useMp4 ? 'mp4' : 'webm';
}

/**
 * @param checkAudio Skip the AAC support probe — for fake-audio/silent clips that
 * won't mux an audio track at all, so an AAC gap shouldn't rule out MP4.
 */
export async function pickMp4ExportCodecs(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  audioChannels: number,
  checkAudio = true,
): Promise<
  | { useMp4: true; encoderCodec: string; muxerCodec: Mp4VideoCodec }
  | { useMp4: false }
> {
  if (typeof VideoEncoder === 'undefined' || (checkAudio && typeof AudioEncoder === 'undefined')) {
    return { useMp4: false };
  }
  const w = width % 2 === 0 ? width : width - 1;
  const h = height % 2 === 0 ? height : height - 1;

  if (checkAudio) {
    // AAC must be supported regardless of which video codec we end up using.
    const { supported: aacOk } = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: audioChannels,
      sampleRate: TARGET_SR,
      bitrate: 192_000,
    });
    if (!aacOk) return { useMp4: false };
  }

  // 1) Try AVC first — universal compatibility with every player out there.
  const avc = await probeVideoCodec(AVC_CODEC_CANDIDATES, w, h, fps, videoBitrate);
  if (avc) return { useMp4: true, encoderCodec: avc, muxerCodec: 'avc' };

  // 2) Fall back to HEVC (H.265) — better compression, available in Safari and
  //    Chromium with hardware encoder. mp4-muxer accepts `codec: 'hevc'`.
  const hevc = await probeVideoCodec(HEVC_CODEC_CANDIDATES, w, h, fps, videoBitrate);
  if (hevc) return { useMp4: true, encoderCodec: hevc, muxerCodec: 'hevc' };

  // 3) Fall back to AV1 in MP4 — software encoder available in Chromium
  //    everywhere; slow but produces a valid .mp4 file at any resolution.
  const av1 = await probeVideoCodec(AV1_CODEC_CANDIDATES, w, h, fps, videoBitrate);
  if (av1) return { useMp4: true, encoderCodec: av1, muxerCodec: 'av1' };

  // 4) Give up on MP4 — caller will fall back to WebM (VP9 + Opus).
  return { useMp4: false };
}

interface PreloadedBitmap {
  id: string;
  /** The exact `imageDataUrl` value the bitmap was decoded from. The worker
   * uses this to skip re-decoding when the same URL is asked for. */
  url: string;
  bitmap: ImageBitmap;
}

/**
 * Decode every image-layer's `imageDataUrl` into an `ImageBitmap` in the main
 * thread, ahead of starting the worker. Two reasons:
 *
 *   1. `createImageBitmap()` runs on a browser-internal thread pool, so it
 *      doesn't block the UI even for big PNG/JPEG inputs.
 *   2. Doing it before init means the worker doesn't need to fetch+decode
 *      data URLs during its critical path, shortening the time-to-first-frame.
 *
 * Failures are swallowed silently — the worker has its own fallback path.
 */
async function preloadLayerBitmaps(layers: Layer[]): Promise<PreloadedBitmap[]> {
  const tasks: Array<Promise<PreloadedBitmap | null>> = [];
  for (const layer of layers) {
    // Animated GIFs are decoded frame-by-frame in the worker via ImageDecoder;
    // createImageBitmap() would only capture the first frame.
    const url = layer.imageParams?.imageDataUrl as string | undefined;
    if (resolveGeneratorType(layer) !== 'image' || !url || layer.imageParams?.isAnimatedGif) continue;
    tasks.push((async () => {
      try {
        const resp = await fetch(url);
        const blob = await resp.blob();
        const bitmap = await createImageBitmap(blob);
        return { id: layer.id, url, bitmap };
      } catch {
        return null;
      }
    })());
  }
  const results = await Promise.all(tasks);
  return results.filter((r): r is PreloadedBitmap => r !== null);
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

/**
 * Sweep stale `__offline_export_*` files from a previous session that crashed
 * before its cleanup timer fired. Anything older than `maxAgeMs` is removed.
 * Best-effort — silently ignores any error.
 */
async function cleanupStaleOpfsExports(maxAgeMs = 60 * 60_000): Promise<void> {
  try {
    const storage: { getDirectory?: () => Promise<FileSystemDirectoryHandle> } | undefined =
      (navigator as unknown as { storage?: { getDirectory?: () => Promise<FileSystemDirectoryHandle> } }).storage;
    if (!storage || typeof storage.getDirectory !== 'function') return;
    const root = await storage.getDirectory();
    // `entries()` is async iterable on FileSystemDirectoryHandle in modern browsers.
    const iter = (root as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries;
    if (typeof iter !== 'function') return;
    const now = Date.now();
    for await (const [name, h] of iter.call(root)) {
      if (!name.startsWith(OPFS_FILE_PREFIX)) continue;
      // Filename format: `${OPFS_FILE_PREFIX}${Date.now()}.${ext}` — pull the
      // timestamp out and skip recent files (might belong to a parallel render).
      const tsMatch = /^__offline_export_(\d+)\./.exec(name);
      if (tsMatch) {
        const ageMs = now - Number(tsMatch[1]);
        if (Number.isFinite(ageMs) && ageMs < maxAgeMs) continue;
      }
      if ((h as FileSystemHandle).kind !== 'file') continue;
      try { await root.removeEntry(name); } catch { /* ignore */ }
    }
  } catch {
    /* best-effort sweep, ignore */
  }
}

/**
 * Estimate the on-disk footprint of the export and compare against
 * `navigator.storage.estimate()`. Returns a warning message when the export
 * would consume >80% of the free quota, otherwise `null`.
 *
 * NOTE: This is a soft check — `estimate()` reports the *origin* quota (which
 * for OPFS is typically a fraction of free disk), and bitrates are VBR so the
 * file might be 1.2–2× larger. Better to err on the side of warning.
 */
async function checkDiskQuota(estimatedBytes: number): Promise<string | null> {
  try {
    const storage = (navigator as unknown as {
      storage?: { estimate?: () => Promise<{ quota?: number; usage?: number }> };
    }).storage;
    if (!storage?.estimate) return null;
    const { quota, usage } = await storage.estimate();
    if (typeof quota !== 'number' || typeof usage !== 'number') return null;
    const free = Math.max(0, quota - usage);
    if (estimatedBytes > free) {
      return `Estimated output (~${formatBytes(estimatedBytes)}) exceeds free OPFS quota (~${formatBytes(free)}). The render may fail near the end. Use "Save as…" to write directly to disk instead.`;
    }
    if (estimatedBytes > free * 0.8) {
      return `Estimated output (~${formatBytes(estimatedBytes)}) is close to the free OPFS quota (~${formatBytes(free)}). Consider using "Save as…" to write directly to disk.`;
    }
    return null;
  } catch {
    return null;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function isStructuredCloneError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'DataCloneError') return true;
  const message = err instanceof Error ? err.message : String(err);
  return /can ?not be cloned|could not be cloned|DataCloneError/i.test(message);
}

/**
 * Estimate the size of the final video file (video bitrate × duration / 8 plus
 * a small audio overhead). Used for the disk-quota check and for the UI hint.
 */
export function estimateOutputSizeBytes(
  videoBitrate: number,
  durationSec: number,
  audioBitrate = 192_000,
): number {
  const total = (videoBitrate + audioBitrate) * durationSec;
  // Hardware encoders in VBR mode can overshoot target bitrate by ~50% on
  // complex scenes, so round up generously for the warning logic.
  return Math.ceil(total * 1.5 / 8);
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

  // 0. Best-effort sweep of stale OPFS scratch files from prior crashed
  //    renders. Run in parallel with audio decoding — never blocks startup.
  void cleanupStaleOpfsExports();

  // Kick off image bitmap decode in parallel with audio decoding. The browser
  // runs createImageBitmap on a dedicated thread pool, so this is "free" — we
  // just need the result before we post init to the worker.
  const bitmapsPromise = preloadLayerBitmaps(settings.layers);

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

  // 3. Pick output codecs (skipped for GIF — no VideoEncoder/muxer involved).
  const evenW = settings.width % 2 === 0 ? settings.width : settings.width - 1;
  const evenH = settings.height % 2 === 0 ? settings.height : settings.height - 1;
  const mp4Codecs = settings.exportAsGif
    ? ({ useMp4: false } as const)
    : await pickMp4ExportCodecs(
        evenW,
        evenH,
        settings.fps,
        settings.videoBitrate,
        Math.max(1, audioChannels),
      );
  const exportFormat: 'mp4' | 'webm' | 'gif' = settings.exportAsGif
    ? 'gif'
    : (mp4Codecs.useMp4 ? 'mp4' : 'webm');

  // WebM is the last-resort fallback once MP4 (AVC/HEVC/AV1) is ruled out — verify VP9/Opus
  // are actually usable here rather than finding out deep inside the worker, after encoders
  // and (for a user-picked save location) the output file stream are already open.
  if (exportFormat === 'webm') {
    if (typeof VideoEncoder === 'undefined') {
      cbs.onError('This browser does not support in-browser video export (WebCodecs API is missing). Try a recent Chrome, Edge, or Firefox.');
      return;
    }
    const videoOk = await VideoEncoder.isConfigSupported({
      codec: 'vp09.00.10.08',
      width: evenW,
      height: evenH,
      bitrate: settings.videoBitrate,
      framerate: settings.fps,
    }).then((r) => r.supported ?? false).catch(() => false);
    const audioOk = typeof AudioEncoder === 'undefined'
      ? false
      : await AudioEncoder.isConfigSupported({
          codec: 'opus',
          numberOfChannels: Math.max(1, audioChannels),
          sampleRate: TARGET_SR,
          bitrate: 192_000,
        }).then((r) => r.supported ?? false).catch(() => false);
    if (!videoOk || !audioOk) {
      cbs.onError('No supported video codec found in this browser (tried MP4 and WebM). Try a recent Chrome, Edge, or Firefox.');
      return;
    }
  }

  // 4. Pick the streaming output target.
  //
  //    Priority:
  //    a) `userOutputHandle` (from `showSaveFilePicker`) — file is written
  //       directly to the location the user chose. No copy, no auto-download.
  //    b) OPFS scratch file — buffered to disk via OPFS, exposed as a Blob in
  //       `onComplete` so the caller can `triggerDownload`. Cleaned up after
  //       a delay.
  //    c) In-memory `ArrayBufferTarget` fallback — only for environments
  //       without OPFS (some Firefox versions). Risky for long renders.
  //
  //    NOTE: We hand the FileSystemFileHandle (cloneable) to the worker. The
  //    writable stream is opened *inside* the worker because
  //    FileSystemWritableFileStream is neither structured-cloneable nor
  //    reliably transferable across workers in current browsers.
  const ext = exportFormat;
  let outputMode: 'user' | 'opfs' | 'memory';
  let outputHandle: FileSystemFileHandle | null = null;
  let opfs: { handle: FileSystemFileHandle; root: FileSystemDirectoryHandle } | null = null;
  let opfsFileName = '';

  if (settings.userOutputHandle) {
    outputMode = 'user';
    outputHandle = settings.userOutputHandle;
  } else {
    opfsFileName = `${OPFS_FILE_PREFIX}${Date.now()}.${ext}`;
    opfs = await tryOpenOpfsHandle(opfsFileName);
    if (opfs) {
      outputMode = 'opfs';
      outputHandle = opfs.handle;
    } else {
      outputMode = 'memory';
    }
  }

  // Soft disk-quota check for OPFS-buffered exports. User-picked files write
  // straight to the chosen drive — the browser surfaces a real OS error there
  // if space runs out, so we don't second-guess it. Skipped for GIF: the
  // bitrate-based estimate doesn't apply to the quantized frame encoder.
  if (outputMode === 'opfs' && exportFormat !== 'gif') {
    const estimated = estimateOutputSizeBytes(settings.videoBitrate, range.endSec - range.startSec);
    const warning = await checkDiskQuota(estimated);
    if (warning) cbs.onWarning?.(warning);
  }

  if (cancelledBeforeWorker) {
    if (opfs) await deleteOpfsFile(opfs.root, opfsFileName);
    cbs.onCancelled?.();
    return;
  }

  // 5. Spawn worker.
  const preloadedBitmaps = await bitmapsPromise;
  if (cancelledBeforeWorker) {
    for (const p of preloadedBitmaps) p.bitmap.close();
    if (opfs) await deleteOpfsFile(opfs.root, opfsFileName);
    cbs.onCancelled?.();
    return;
  }
  const offCanvas = new OffscreenCanvas(settings.width, settings.height);
  const worker = new OfflineRenderWorkerCtor();

  // Update cancel handle to forward to the live worker.
  let cancelRequested = cancelledBeforeWorker;
  let cleanedUp = false;
  const cleanup = async (deleteScratch: boolean) => {
    if (cleanedUp) return;
    cleanedUp = true;
    try { worker.terminate(); } catch { /* ignore */ }
    if (deleteScratch && opfs) {
      await deleteOpfsFile(opfs.root, opfsFileName);
    }
    // For `user-picker` mode the worker calls `writable.abort()` on cancel,
    // which removes the in-progress file. Nothing to do on the main side.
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

  // Progress / ETA tracking. Preroll (warming up the analyzer before `range.startFrame`) and
  // the actual render/encode are reported to the UI as one continuous 0..combinedTotal counter
  // — not two separate 0..100% bars — so the progress bar doesn't visibly jump back to 0 when
  // preroll hands off to rendering.
  const startTimeMs = performance.now();
  let currentPhase: OfflineRenderPhase = 'preparing';
  const combinedTotal = range.startFrame + range.totalFrames;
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

  const mimeForFormat = (format: 'mp4' | 'webm' | 'gif') =>
    format === 'mp4' ? 'video/mp4' : format === 'webm' ? 'video/webm' : 'image/gif';

  const completeFromBuffer = (buffer: ArrayBuffer, format: 'mp4' | 'webm' | 'gif') => {
    const mime = mimeForFormat(format);
    cbs.onComplete({ kind: 'download', blob: new Blob([buffer], { type: mime }), mime });
  };

  const completeFromOpfs = async (format: 'mp4' | 'webm' | 'gif') => {
    if (!opfs) {
      cbs.onError('OPFS handle missing');
      return;
    }
    try {
      const file = await opfs.handle.getFile();
      const mime = mimeForFormat(format);
      const blob = file.type === mime ? file : new Blob([file], { type: mime });
      cbs.onComplete({ kind: 'download', blob, mime });
      // Cleanup AFTER the user has had time to download. 5 minutes lets the
      // browser stream the file lazily for huge OPFS exports.
      setTimeout(() => { void deleteOpfsFile(opfs!.root, opfsFileName); }, 5 * 60_000);
    } catch (err) {
      cbs.onError(`Failed to read OPFS output: ${err}`);
    }
  };

  const completeUserPicker = () => {
    cbs.onComplete({ kind: 'saved', fileName: settings.userOutputName ?? 'video' });
  };

  worker.onmessage = (e: MessageEvent) => {
    const msg = e.data as
      | { type: 'ready' }
      | { type: 'phase'; phase: OfflineRenderPhase; total?: number }
      | { type: 'progress'; framesEncoded: number; totalFrames: number }
      | { type: 'preroll'; framesPrerolled: number; totalPreroll: number }
      | { type: 'warning'; message: string }
      | { type: 'complete'; via: 'fs' | 'memory'; buffer?: ArrayBuffer; format: 'mp4' | 'webm' | 'gif' }
      | { type: 'cancelled' }
      | { type: 'error'; message: string };

    if (msg.type === 'ready') {
      // Worker has loaded fonts/images and is about to start the render loop.
      return;
    }
    if (msg.type === 'phase') {
      currentPhase = msg.phase;
      if (msg.phase === 'audio' || msg.phase === 'finalizing') {
        // Surface a "done" progress update so the UI can show "Finalizing…" etc.
        handleProgress(combinedTotal, combinedTotal);
      }
      return;
    }
    if (msg.type === 'preroll') {
      // framesPrerolled is 0..range.startFrame — report it against the combined total so the
      // bar keeps climbing (rather than resetting to 0%) once rendering itself starts below.
      handleProgress(msg.framesPrerolled, combinedTotal);
      return;
    }
    if (msg.type === 'warning') {
      // Non-fatal — surface to console (e.g. issues like OPFS being unavailable are visible
      // during testing without aborting the render) and to the UI via the same onWarning path
      // used for warnings raised directly in this file (disk quota, OPFS-in-worker fallback).
      // eslint-disable-next-line no-console
      console.warn('[OfflineRenderer]', msg.message);
      cbs.onWarning?.(msg.message);
      return;
    }
    if (msg.type === 'progress') {
      // msg.framesEncoded is 0..range.totalFrames (render-local); offset by the preroll frame
      // count so it continues where the preroll counter above left off.
      handleProgress(range.startFrame + msg.framesEncoded, combinedTotal);
      return;
    }
    if (msg.type === 'complete') {
      void (async () => {
        if (msg.via === 'fs') {
          if (outputMode === 'user') {
            completeUserPicker();
          } else {
            await completeFromOpfs(msg.format);
          }
        } else if (msg.buffer) {
          completeFromBuffer(msg.buffer, msg.format);
        } else {
          cbs.onError('Worker completed without buffer');
        }
        await cleanup(/* deleteScratch */ false);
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

  const buildInitMessage = (
    fileHandle: FileSystemFileHandle | null,
    bitmaps: PreloadedBitmap[],
  ) => ({
    type: 'init' as const,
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
    layers: settings.layers,
    transform: settings.transform,
    processing: settings.processing,
    cropToDefaultRatio: settings.cropToDefaultRatio,
    backgroundColor: settings.backgroundColor,
    sensitivity: settings.sensitivity,
    smoothing: settings.smoothing,
    crossingDetectors: settings.crossingDetectors,
    removeWatermark: settings.removeWatermark ?? false,
    timelineMode: settings.timelineMode ?? false,
    accuratePreroll: settings.accuratePreroll ?? false,
    videoBitrate: settings.videoBitrate,
    format: exportFormat,
    encoderCodec: mp4Codecs.useMp4 ? mp4Codecs.encoderCodec : undefined,
    mp4MuxerCodec: mp4Codecs.useMp4 ? mp4Codecs.muxerCodec : undefined,
    fileHandle,
    preloadedBitmaps: bitmaps,
  });

  const buildTransferList = (bitmaps: PreloadedBitmap[]): Transferable[] => {
    const transfer: Transferable[] = [offCanvas, audioLeft.buffer];
    if (audioLeft !== audioRight) transfer.push(audioRight.buffer);
    for (const p of bitmaps) transfer.push(p.bitmap);
    return transfer;
  };

  const postInit = (fileHandle: FileSystemFileHandle | null, bitmaps: PreloadedBitmap[]) => {
    worker.postMessage(buildInitMessage(fileHandle, bitmaps), buildTransferList(bitmaps));
  };

  let initPosted = false;
  try {
    postInit(outputHandle, preloadedBitmaps);
    initPosted = true;
  } catch (err) {
    if (!isStructuredCloneError(err)) {
      await cleanup(true);
      throw err;
    }

    // WebKit/iOS can expose OPFS or File System Access handles but reject
    // cloning them into a worker. Fall back to the worker's in-memory muxer.
    if (outputHandle) {
      cbs.onWarning?.('This browser cannot stream the export to a file from a worker. Falling back to a browser download.');
      if (opfs) {
        await deleteOpfsFile(opfs.root, opfsFileName);
        opfs = null;
        opfsFileName = '';
      }
      outputHandle = null;
      outputMode = 'memory';
      try {
        postInit(null, preloadedBitmaps);
        initPosted = true;
      } catch (retryErr) {
        if (!isStructuredCloneError(retryErr)) {
          await cleanup(true);
          throw retryErr;
        }
        for (const p of preloadedBitmaps) p.bitmap.close();
        try {
          postInit(null, []);
          initPosted = true;
        } catch (finalErr) {
          if (isStructuredCloneError(finalErr)) {
            await cleanup(true);
            throw new Error('This browser cannot start the local export worker because one of the required render objects is not transferable.');
          }
          await cleanup(true);
          throw finalErr;
        }
      }
    } else {
      for (const p of preloadedBitmaps) p.bitmap.close();
      try {
        postInit(null, []);
        initPosted = true;
      } catch (retryErr) {
        if (isStructuredCloneError(retryErr)) {
          await cleanup(true);
          throw new Error('This browser cannot start the local export worker because one of the required render objects is not transferable.');
        }
        await cleanup(true);
        throw retryErr;
      }
    }
  }

  if (!initPosted) {
    await cleanup(true);
    throw new Error('This browser cannot start the local export worker.');
  }

  // If cancellation was requested before init reached the worker, push the
  // cancel message right after init.
  if (cancelRequested) {
    try { worker.postMessage({ type: 'cancel' }); } catch { /* ignore */ }
  }
}
