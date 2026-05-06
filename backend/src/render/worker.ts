import { spawn } from 'child_process';
import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'fs';
import { join, dirname, resolve } from 'path';
import os from 'os';
import { createHash } from 'node:crypto';
import { Worker as ThreadWorker } from 'worker_threads';
import { EventEmitter } from 'events';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Image } from '@napi-rs/canvas';
import { decodeAudioFile, analyzeAudio } from './analyzer.js';
import type { AudioData } from './analyzer.js';
import { runBrowserRenderJob } from './browserRenderer.js';
import { renderFrame, resetRendererState } from './renderer.js';
import type { RenderSettings } from './renderer.js';
import { config } from '../config.js';
import { preloadFonts } from './fonts.js';
import { createEffectInstance, getEffectDefaults, getEffectSpectrumCommonDefaults, STATEFUL_EFFECT_NAMES, type EffectName } from '@shared/effects/registry.js';
import type { EffectState } from '@shared/effects/BaseEffect.js';
import { getPalette } from './palettes.js';
import type { PaletteName } from './palettes.js';
import { normalizeRenderRange } from '@shared/renderRange.js';
import { applyAudioSettings, applySpectrumCommonSettings, hasDistinctLayerAudioSettings } from '@shared/renderUtils.js';

export type { RenderSettings };

// ---------------------------------------------------------------------------
// Resume manifest
// ---------------------------------------------------------------------------

interface RenderManifest {
  schemaVersion: 1;
  jobId: string;
  settingsHash: string;
  fps: number;
  width: number;
  height: number;
  quality: string;
  segmentDurationSec: number;
  segmentCount: number;
  completedSegments: number[];
  presimDone: boolean;
}

function readManifest(workDir: string): RenderManifest | null {
  const p = join(workDir, 'manifest.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as RenderManifest;
  } catch {
    return null;
  }
}

function writeManifest(workDir: string, manifest: RenderManifest): void {
  writeFileSync(join(workDir, 'manifest.json'), JSON.stringify(manifest), 'utf8');
}

export type RenderWorkerStatus = 'processing' | 'done' | 'error' | 'cancelled';
export type RenderWorkerPatch = {
  status?: RenderWorkerStatus;
  progress?: number;
  error?: string;
  outputPath?: string;
};

export interface RunRenderJobOptions {
  onUpdate?: (patch: RenderWorkerPatch) => void;
}

/**
 * How many frames to render (and discard) before a worker's real chunk
 * to warm up the canvas trail state. With trailAlpha ≈ 0.978 at 30 fps,
 * 10 frames reduce the "blank canvas" residual to < 1e-20 — effectively zero.
 */
const WARMUP_FRAMES = 10;

/**
 * Stateful effects need extra warmup frames so the canvas trail (e.g. smoke glow)
 * reaches steady state before the real chunk begins.
 * ColorSmokeEffect uses a 6% black fade per frame: (0.94)^100 ≈ 0.002 residual — near zero.
 */
const WARMUP_FRAMES_STATEFUL = 100;

const DEFAULT_MAX_INFLIGHT_FRAME_BYTES = 256 * 1024 * 1024;
const DEFAULT_MAX_INFLIGHT_FRAMES_CAP = 8;

function resolveMaxInflightFrames(width: number, height: number): number {
  const frameBytes = Math.max(1, width * height * 4);
  return Math.max(
    1,
    Math.min(DEFAULT_MAX_INFLIGHT_FRAMES_CAP, Math.floor(DEFAULT_MAX_INFLIGHT_FRAME_BYTES / frameBytes)),
  );
}

/**
 * Convert a numeric FPS to an FFmpeg-compatible rate string.
 * Integer values pass through as-is; common NTSC fractional rates are
 * expressed as exact integer ratios to avoid accumulated timing drift.
 */
function toFfmpegRate(fps: number): string {
  const ntsc: [number, string][] = [
    [23.976, '24000/1001'],
    [23.98,  '24000/1001'],
    [29.97,  '30000/1001'],
    [59.94,  '60000/1001'],
  ];
  for (const [val, frac] of ntsc) {
    if (Math.abs(fps - val) < 0.005) return frac;
  }
  return String(fps);
}

// ---------------------------------------------------------------------------
// Segmented render helpers
// ---------------------------------------------------------------------------

interface RenderSegment {
  index: number;
  /** First real frame to render (global frame index, inclusive). */
  startFrame: number;
  /** One past the last real frame (global frame index, exclusive). */
  endFrame: number;
  /** Where warmup begins for this segment (global frame index). */
  warmupStartFrame: number;
  /** Absolute path of the temp segment MP4 (no audio). */
  outputPath: string;
}

/**
 * Divide a track into fixed-duration segments.  Warmup window for each
 * segment starts warmupSize frames before startFrame (clamped to 0).
 */
function buildSegments(
  startFrame: number,
  endFrame: number,
  framesPerSegment: number,
  warmupSize: number,
  tmpDir: string,
): RenderSegment[] {
  const segments: RenderSegment[] = [];
  let start = startFrame;
  let idx = 0;
  while (start < endFrame) {
    const end = Math.min(start + framesPerSegment, endFrame);
    segments.push({
      index: idx,
      startFrame: start,
      endFrame: end,
      warmupStartFrame: Math.max(0, start - warmupSize),
      outputPath: join(tmpDir, `seg_${String(idx).padStart(3, '0')}.mp4`),
    });
    start = end;
    idx++;
  }
  return segments;
}

/**
 * Pre-simulate stateful effects across the entire track, capturing per-segment
 * (and per-sub-chunk) effect states so workers can reproduce the exact same
 * particle trajectories in parallel without visible seams.
 *
 * Returns two arrays indexed by [segmentIndex][subChunkIndex]:
 *  - boundaryStates:    effect states at the first real frame of each sub-chunk
 *  - warmupStartStates: effect states at the start of each sub-chunk's warmup window
 */
function runPreSimulation(
  segments: RenderSegment[],
  numWorkers: number,
  frameDataList: AudioData[],
  layers: RenderSettings['layers'],
  sensitivity: number,
  smoothing: number,
  ssWidth: number,
  ssHeight: number,
): {
  boundaryStates: Array<Array<Record<string, EffectState>>>;
  warmupStartStates: Array<Array<Record<string, EffectState>>>;
} {
  const total = frameDataList.length;
  const lw = 1920;
  const lh = Math.round(ssHeight / (ssWidth / lw));

  // Build per-segment sub-chunk layout (mirrors dispatch logic in renderSegmentToFile)
  const segChunks: Array<Array<{ startFrame: number; endFrame: number; warmupStartFrame: number }>> = segments.map((seg) => {
    const segFrames = seg.endFrame - seg.startFrame;
    const subChunkSize = Math.ceil(segFrames / numWorkers);
    const chunks = [];
    for (let k = 0; k < numWorkers; k++) {
      const start = seg.startFrame + k * subChunkSize;
      if (start >= seg.endFrame) break;
      const end = Math.min(start + subChunkSize, seg.endFrame);
      chunks.push({
        startFrame: start,
        endFrame: end,
        warmupStartFrame: Math.max(0, start - seg.warmupStartFrame <= 0 ? 0 : start - (seg.startFrame - seg.warmupStartFrame)),
      });
    }
    // Propagate warmupStartFrame from segment into sub-chunks:
    // worker 0 gets the segment's warmupStart; subsequent workers start from their own start minus warmup
    // (but use segment warmup size as the reference).
    const segWarmupSize = seg.startFrame - seg.warmupStartFrame;
    return chunks.map((c, k) => ({
      ...c,
      warmupStartFrame: k === 0 ? seg.warmupStartFrame : Math.max(seg.startFrame, c.startFrame - segWarmupSize),
    }));
  });

  // Build per-boundary capture targets: { atFrame, segIdx, chunkIdx, kind }
  type Capture = { frame: number; segIdx: number; chunkIdx: number; kind: 'boundary' | 'warmupStart' };
  const captures: Capture[] = [];
  for (let s = 0; s < segments.length; s++) {
    for (let k = 0; k < segChunks[s].length; k++) {
      const c = segChunks[s][k];
      captures.push({ frame: c.startFrame,      segIdx: s, chunkIdx: k, kind: 'boundary' });
      captures.push({ frame: c.warmupStartFrame, segIdx: s, chunkIdx: k, kind: 'warmupStart' });
    }
  }

  // Allocate result arrays
  const boundaryStates: Array<Array<Record<string, EffectState>>> = segChunks.map((chunks) =>
    Array.from({ length: chunks.length }, (): Record<string, EffectState> => ({}))
  );
  const warmupStartStates: Array<Array<Record<string, EffectState>>> = segChunks.map((chunks) =>
    Array.from({ length: chunks.length }, (): Record<string, EffectState> => ({}))
  );

  // One simulation instance per layer so multiple stateful effects of the same type stay isolated.
  const simInstances = new Map<string, ReturnType<typeof createEffectInstance>>();
  const layerPrevAudio = new Map<string, AudioData>();
  let globalPrevAudio: AudioData | null = null;
  for (const layer of layers) {
    if (layer.layerType !== 'effect' && layer.effect === undefined) continue;
    const eName = (layer.effect ?? '') as EffectName;
    if (STATEFUL_EFFECT_NAMES.has(eName)) {
      simInstances.set(layer.id, createEffectInstance(eName, layer.id));
    }
  }

  const captureStates = (targets: Capture[], kind: 'boundary' | 'warmupStart', frame: number): void => {
    for (const t of targets) {
      if (t.kind !== kind || t.frame !== frame) continue;
      const dst = kind === 'boundary' ? boundaryStates[t.segIdx][t.chunkIdx] : warmupStartStates[t.segIdx][t.chunkIdx];
      for (const layer of layers) {
        if (layer.layerType !== 'effect' && layer.effect === undefined) continue;
        const eName = (layer.effect ?? '') as EffectName;
        if (!STATEFUL_EFFECT_NAMES.has(eName)) continue;
        const inst = simInstances.get(layer.id);
        if (!inst) continue;
        const state = inst.getState();
        if (state) dst[layer.id] = state;
      }
    }
  };

  for (let frame = 0; frame < total; frame++) {
    // Capture BEFORE tick (non-zero warmup starts + all boundaries)
    captureStates(captures.filter(c => c.frame > 0 && c.kind === 'warmupStart'), 'warmupStart', frame);
    captureStates(captures, 'boundary', frame);

    // Tick all stateful effects
    const rawFrameData = frameDataList[frame];
    const globalFrameData = applyAudioSettings(rawFrameData, sensitivity, smoothing, globalPrevAudio ?? undefined);
    globalPrevAudio = globalFrameData;
    for (const layer of layers) {
      if (layer.layerType !== 'effect' && layer.effect === undefined) continue;
      const eName = (layer.effect ?? '') as EffectName;
      const inst = simInstances.get(layer.id);
      if (inst) {
        const layerFrameData = hasDistinctLayerAudioSettings(layer, sensitivity, smoothing)
          ? applyAudioSettings(
            rawFrameData,
            layer.layerSensitivity ?? sensitivity,
            layer.layerSmoothing ?? smoothing,
            layerPrevAudio.get(layer.id),
          )
          : globalFrameData;
        if (hasDistinctLayerAudioSettings(layer, sensitivity, smoothing)) {
          layerPrevAudio.set(layer.id, layerFrameData);
        } else {
          layerPrevAudio.delete(layer.id);
        }
        const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
          ? layer.customPalette
          : getPalette(layer.palette as PaletteName);
        const effectParams = { ...getEffectDefaults(eName), ...layer.effectParams };
        const tunedData = applySpectrumCommonSettings(
          layerFrameData,
          { ...getEffectSpectrumCommonDefaults(eName), ...layer.effectSpectrumCommon },
        );
        inst.tick(tunedData, lw, lh, colors, effectParams);
      }
    }

    // After frame 0 tick: particles are initialized — capture warmup-starts that begin at 0
    if (frame === 0) {
      captureStates(captures.filter(c => c.frame === 0 && c.kind === 'warmupStart'), 'warmupStart', 0);
    }
  }

  return { boundaryStates, warmupStartStates };
}

/**
 * Send `clearCanvas` to all workers and wait for all acknowledgements.
 * Called before rendering each segment (except the first) to flush old trail state.
 */
async function clearWorkerCanvases(workers: ThreadWorker[]): Promise<void> {
  await Promise.all(workers.map((w) =>
    new Promise<void>((resolve) => {
      const onMsg = (m: { type: string }) => {
        if (m.type === 'canvasCleared') {
          w.off('message', onMsg);
          resolve();
        }
      };
      w.on('message', onMsg);
      w.postMessage({ type: 'clearCanvas' });
    }),
  ));
}

/**
 * Render one segment's frames to a temp MP4 file (no audio).
 * Reuses the already-initialized worker pool.
 */
async function renderSegmentToFile(
  segment: RenderSegment,
  frameDataList: AudioData[],
  threadWorkers: ThreadWorker[],
  numWorkers: number,
  boundaryStates: Array<Record<string, EffectState>>,
  warmupStartStates: Array<Record<string, EffectState>>,
  reorderBuffer: Map<number, Uint8Array>,
  frameEmitter: EventEmitter,
  releaseToken: (nextFrameToWrite?: number) => void,
  settings: {
    ssWidth: number; ssHeight: number; fps: number;
    videoBitrate: number; quality: string;
    width: number; height: number;
  },
  ffmpegPath: string,
  checkCancelled: () => void,
  renderedFramesBeforeSegment: number,
  /** Called after each frame is written to ffmpeg with the number of output frames written so far. */
  onFrameWritten: (renderedFrames: number) => void,
): Promise<void> {
  const { ssWidth, ssHeight, fps, videoBitrate, quality, width, height } = settings;
  const segFrames = segment.endFrame - segment.startFrame;
  const subChunkSize = Math.ceil(segFrames / numWorkers);

  // Spawn ffmpeg for this segment — NO audio, output to temp file
  const ssScale = quality === 'ultra' ? 2 : 1;
  const segFfmpegArgs = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-s', `${ssWidth}x${ssHeight}`,
    '-r', toFfmpegRate(fps),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-b:v', `${videoBitrate}`,
    '-preset', quality === 'ultra' ? 'slow' : 'fast',
    ...(ssScale > 1 ? ['-vf', `scale=${width}:${height}:flags=lanczos`] : []),
    '-pix_fmt', 'yuv420p',
    // No audio inputs or flags
    segment.outputPath,
  ];

  mkdirSync(dirname(segment.outputPath), { recursive: true });

  const segFfmpeg = spawn(ffmpegPath, segFfmpegArgs, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  segFfmpeg.stdout!.pipe(process.stdout);
  segFfmpeg.stderr!.pipe(process.stderr);
  segFfmpeg.stdin!.on('error', () => {});

  let segFfmpegExited = false;
  const segFfmpegDone = new Promise<void>((resolve, reject) => {
    segFfmpeg.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
    segFfmpeg.on('close', (code) => {
      segFfmpegExited = true;
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code} (segment ${segment.index})`));
    });
  });
  segFfmpegDone.catch(() => {});

  // Dispatch sub-chunks to workers
  for (let k = 0; k < numWorkers; k++) {
    const subStart = segment.startFrame + k * subChunkSize;
    if (subStart >= segment.endFrame) break;
    const subEnd = Math.min(subStart + subChunkSize, segment.endFrame);
    const segWarmupSize = segment.startFrame - segment.warmupStartFrame;
    const warmupStart = k === 0
      ? segment.warmupStartFrame
      : Math.max(segment.startFrame, subStart - segWarmupSize);

    const initialEffectStates = boundaryStates[k] ?? {};
    const warmupStartStatesChunk = warmupStartStates[k] ?? {};

    threadWorkers[k].postMessage({
      type: 'renderChunk',
      warmupFrames: frameDataList.slice(warmupStart, subStart),
      frames: frameDataList.slice(subStart, subEnd),
      startIndex: subStart,
      initialEffectStates: Object.keys(initialEffectStates).length > 0 ? initialEffectStates : undefined,
      warmupStartEffectStates: Object.keys(warmupStartStatesChunk).length > 0 ? warmupStartStatesChunk : undefined,
    });
  }

  // Drain reorderBuffer → segment ffmpeg in frame order
  let nextToWrite = segment.startFrame;
  let renderedFrames = renderedFramesBeforeSegment;
  while (nextToWrite < segment.endFrame && !segFfmpegExited) {
    checkCancelled();

    if (!reorderBuffer.has(nextToWrite)) {
      await new Promise<void>((res, rej) => {
        const onFrame = () => { frameEmitter.off('workerError', onErr); res(); };
        const onErr  = (e: Error) => { frameEmitter.off('frame', onFrame); rej(e); };
        frameEmitter.once('frame', onFrame);
        frameEmitter.once('workerError', onErr);
      });
      continue;
    }

    const frame = reorderBuffer.get(nextToWrite)!;
    reorderBuffer.delete(nextToWrite);
    nextToWrite++;
    renderedFrames++;

    try {
      const canContinue = segFfmpeg.stdin!.write(frame);
      if (!canContinue && !segFfmpegExited) {
        await new Promise<void>((resolve) => {
          const onDrain = () => { segFfmpeg.removeListener('close', onClose); resolve(); };
          const onClose = () => { segFfmpeg.stdin!.removeListener('drain', onDrain); resolve(); };
          segFfmpeg.stdin!.once('drain', onDrain);
          segFfmpeg.once('close', onClose);
        });
      }
      onFrameWritten(renderedFrames);
    } finally {
      releaseToken(nextToWrite);
    }
  }

  segFfmpeg.stdin!.end();
  await segFfmpegDone;
}

async function preloadImages(layers: RenderSettings['layers']): Promise<Map<string, Image>> {
  const images = new Map<string, Image>();
  await Promise.all(layers.map(async (layer) => {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) return;
    try {
      images.set(layer.id, await loadImage(layer.imageDataUrl));
    } catch {
      // Match frameWorker behavior: skip unloadable images.
    }
  }));
  return images;
}

async function writeFrameToFfmpeg(
  ffmpegStdin: NodeJS.WritableStream,
  frame: Uint8Array,
  isExited: () => boolean,
): Promise<void> {
  const canContinue = ffmpegStdin.write(frame);
  if (canContinue || isExited()) return;
  await new Promise<void>((resolve) => {
    const onDrain = () => { cleanup(); resolve(); };
    const onClose = () => { cleanup(); resolve(); };
    const cleanup = () => {
      ffmpegStdin.removeListener('drain', onDrain);
      ffmpegStdin.removeListener('close', onClose);
    };
    ffmpegStdin.once('drain', onDrain);
    ffmpegStdin.once('close', onClose);
  });
}

function createSegmentFfmpeg(
  segment: RenderSegment,
  settings: {
    ssWidth: number; ssHeight: number; fps: number;
    videoBitrate: number; quality: string;
    width: number; height: number;
  },
  ffmpegPath: string,
): {
  stdin: NodeJS.WritableStream;
  isExited: () => boolean;
  done: Promise<void>;
} {
  const { ssWidth, ssHeight, fps, videoBitrate, quality, width, height } = settings;
  const ssScale = quality === 'ultra' ? 2 : 1;
  const args = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'rgba',
    '-s', `${ssWidth}x${ssHeight}`,
    '-r', toFfmpegRate(fps),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-b:v', `${videoBitrate}`,
    '-preset', quality === 'ultra' ? 'slow' : 'fast',
    ...(ssScale > 1 ? ['-vf', `scale=${width}:${height}:flags=lanczos`] : []),
    '-pix_fmt', 'yuv420p',
    segment.outputPath,
  ];

  mkdirSync(dirname(segment.outputPath), { recursive: true });
  const proc = spawn(ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  proc.stdout!.pipe(process.stdout);
  proc.stderr!.pipe(process.stderr);
  proc.stdin!.on('error', () => {});

  let exited = false;
  const done = new Promise<void>((resolve, reject) => {
    proc.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
    proc.on('close', (code) => {
      exited = true;
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code} (segment ${segment.index})`));
    });
  });
  done.catch(() => {});

  return {
    stdin: proc.stdin!,
    isExited: () => exited,
    done,
  };
}

async function runSequentialSegmentedRender(
  segments: RenderSegment[],
  completedSegments: Set<number>,
  frameDataList: AudioData[],
  settings: RenderSettings,
  renderSettings: {
    ssWidth: number; ssHeight: number; fps: number;
    videoBitrate: number; quality: string;
    width: number; height: number;
  },
  ffmpegPath: string,
  checkCancelled: () => void,
  onFrameWritten: (renderedFrames: number) => void,
  onSegmentComplete: (segmentIndex: number) => void,
): Promise<void> {
  resetRendererState();
  await preloadFonts(settings.layers);
  const images = await preloadImages(settings.layers);

  const { ssWidth, ssHeight, fps } = renderSettings;
  const outputCanvas = createCanvas(ssWidth, ssHeight);
  const outputCtx = outputCanvas.getContext('2d');
  (outputCtx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
  const lw = 1920;
  const lh = Math.round(ssHeight / (ssWidth / lw));
  const workingCanvas = createCanvas(lw, lh);
  const workingCtx = workingCanvas.getContext('2d');
  (workingCtx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';

  const prerollEnd = segments[0]?.startFrame ?? 0;
  for (let frameIndex = 0; frameIndex < prerollEnd; frameIndex++) {
    checkCancelled();
    renderFrame(
      frameDataList[frameIndex],
      settings.sensitivity,
      settings.smoothing,
      ssWidth,
      ssHeight,
      fps,
      settings.layers,
      settings.transform,
      settings.backgroundColor,
      0,
      outputCtx,
      images,
      workingCtx,
      workingCanvas,
      !settings.removeWatermark,
      settings.timelineMode,
      frameIndex / fps,
    );
  }

  let renderedFrames = 0;
  for (const segment of segments) {
    checkCancelled();
    const shouldWrite = !completedSegments.has(segment.index);
    const ffmpeg = shouldWrite
      ? createSegmentFfmpeg(segment, renderSettings, ffmpegPath)
      : null;

    for (let frameIndex = segment.startFrame; frameIndex < segment.endFrame; frameIndex++) {
      checkCancelled();
      renderFrame(
        frameDataList[frameIndex],
        settings.sensitivity,
        settings.smoothing,
        ssWidth,
        ssHeight,
        fps,
        settings.layers,
        settings.transform,
        settings.backgroundColor,
        0,
        outputCtx,
        images,
        workingCtx,
        workingCanvas,
        !settings.removeWatermark,
        settings.timelineMode,
        frameIndex / fps,
      );

      if (ffmpeg) {
        const raw = outputCanvas.data();
        await writeFrameToFfmpeg(ffmpeg.stdin, Buffer.from(raw), ffmpeg.isExited);
      }
      renderedFrames++;
      onFrameWritten(renderedFrames);
    }

    if (ffmpeg) {
      ffmpeg.stdin.end();
      await ffmpeg.done;
      onSegmentComplete(segment.index);
    }
  }
}

/**
 * Concat all segment MP4 files and mux with audio into the final output.
 * Uses -c:v copy so no re-encoding happens.
 */
async function concatSegmentsWithAudio(
  segments: RenderSegment[],
  audioFilePath: string,
  outputPath: string,
  videoBitrate: number,
  audioStartSec: number,
  audioDurationSec: number,
  ffmpegPath: string,
): Promise<void> {
  const tmpDir = dirname(segments[0].outputPath);
  const concatListPath = join(tmpDir, 'concat.txt');
  const lines = segments.map((s) => `file '${s.outputPath.replace(/\\/g, '/')}'`).join('\n');
  writeFileSync(concatListPath, lines + '\n', 'utf8');

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpegPath, [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', concatListPath,
      '-ss', `${audioStartSec}`,
      '-t', `${audioDurationSec}`,
      '-i', audioFilePath,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-b:v', `${videoBitrate}`,
      '-shortest',
      outputPath,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout!.pipe(process.stdout);
    proc.stderr!.pipe(process.stderr);
    proc.on('error', (err) => reject(new Error(`FFmpeg concat error: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg concat exited with code ${code}`));
    });
  });
}

function cleanupDir(dir: string): void {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* best-effort */ }
}

// ---------------------------------------------------------------------------
// Main render job
// ---------------------------------------------------------------------------

export async function runRenderJob(
  jobId: string,
  audioFilePath: string,
  settings: RenderSettings,
  outputPath: string,
  signal?: AbortSignal,
  options?: RunRenderJobOptions,
): Promise<void> {
  const emitUpdate = (patch: RenderWorkerPatch) => options?.onUpdate?.(patch);
  const checkCancelled = () => {
    if (signal?.aborted) throw new Error('cancelled');
  };

  let threadWorkers: ThreadWorker[] = [];
  let tmpDir: string | null = null;

  // Backpressure semaphore — initialized after render resolution is known.
  let maxInflightFrames = 1;
  let inflightTokens = maxInflightFrames;
  let tokenWindowStartFrame = 0;
  const pendingTokenRequests: Array<{ frameIndex: number; resolve: () => void }> = [];

  function drainTokenRequests(): void {
    if (pendingTokenRequests.length > 1) {
      pendingTokenRequests.sort((a, b) => a.frameIndex - b.frameIndex);
    }
    while (
      inflightTokens > 0 &&
      pendingTokenRequests.length > 0 &&
      pendingTokenRequests[0].frameIndex < tokenWindowStartFrame + maxInflightFrames
    ) {
      inflightTokens--;
      pendingTokenRequests.shift()!.resolve();
    }
  }

  function acquireToken(frameIndex: number): Promise<void> {
    return new Promise<void>((resolve) => {
      pendingTokenRequests.push({ frameIndex, resolve });
      drainTokenRequests();
    });
  }

  function resetTokenWindow(startFrame: number): void {
    tokenWindowStartFrame = startFrame;
    drainTokenRequests();
  }

  function releaseToken(nextFrameToWrite?: number): void {
    if (typeof nextFrameToWrite === 'number' && Number.isFinite(nextFrameToWrite)) {
      tokenWindowStartFrame = Math.max(tokenWindowStartFrame, nextFrameToWrite);
    }
    inflightTokens = Math.min(maxInflightFrames, inflightTokens + 1);
    drainTokenRequests();
  }

  try {
    emitUpdate({ status: 'processing', progress: 0 });

    if (settings.browserRender) {
      await runBrowserRenderJob(
        jobId,
        audioFilePath,
        settings,
        outputPath,
        signal,
        { onUpdate: emitUpdate },
      );
      emitUpdate({ status: 'done', progress: 100, outputPath });
      return;
    }

    // Step 1: Decode audio
    const { pcm, sampleRate } = await decodeAudioFile(audioFilePath);
    checkCancelled();

    // Step 2: Analyze audio — produces one AudioData per frame
    const frameDataList = analyzeAudio(
      pcm,
      sampleRate,
      settings.fps,
      settings.beatMinLevel,
    );
    checkCancelled();

    emitUpdate({ progress: 3 });

    const { width, height, fps, layers, transform, backgroundColor, videoBitrate, quality, removeWatermark, timelineMode } = settings;
    const renderRange = normalizeRenderRange({
      requestedStartSec: settings.renderStartSec,
      requestedEndSec: settings.renderEndSec,
      durationSec: pcm.length / sampleRate,
      fps,
    });
    if (!renderRange) throw new Error('Invalid export range');
    const total = renderRange.totalFrames;

    // Step 3: Supersampling scale for ultra quality
    const ssScale = quality === 'ultra' ? 2 : 1;
    const ssWidth  = width  * ssScale;
    const ssHeight = height * ssScale;
    maxInflightFrames = resolveMaxInflightFrames(ssWidth, ssHeight);
    inflightTokens = maxInflightFrames;

    // Ensure output directory exists
    mkdirSync(dirname(outputPath), { recursive: true });

    // Step 4: Build segments
    const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, config.renderFrameWorkers));

    const hasStatefulEffects = layers.some(l =>
      (l.layerType === 'effect' || l.effect !== undefined) &&
      STATEFUL_EFFECT_NAMES.has((l.effect ?? '') as EffectName)
    );
    const warmupSize = hasStatefulEffects
      ? Math.min(Math.ceil(WARMUP_FRAMES_STATEFUL * fps / 30), Math.ceil(config.renderSegmentDurationSec * fps))
      : WARMUP_FRAMES;

    const framesPerSegment = Math.ceil(config.renderSegmentDurationSec * fps);
    tmpDir = resolve(config.outputsDir, jobId, 'work');

    const settingsHash = createHash('sha256').update(JSON.stringify(settings)).digest('hex');

    let existingManifest = readManifest(tmpDir);
    const completedSegments = new Set<number>();

    if (existingManifest && existingManifest.settingsHash === settingsHash) {
      for (const idx of existingManifest.completedSegments) {
        completedSegments.add(idx);
      }
    } else {
      cleanupDir(tmpDir);
      existingManifest = null;
    }

    mkdirSync(tmpDir, { recursive: true });

    const segments = buildSegments(renderRange.startFrame, renderRange.endFrame, framesPerSegment, warmupSize, tmpDir);

    const currentManifest: RenderManifest = existingManifest ?? {
      schemaVersion: 1,
      jobId,
      settingsHash,
      fps,
      width,
      height,
      quality,
      segmentDurationSec: config.renderSegmentDurationSec,
      segmentCount: segments.length,
      completedSegments: [],
      presimDone: false,
    };
    writeManifest(tmpDir, currentManifest);

    emitUpdate({ progress: 4 });

    if (numWorkers === 1) {
      await runSequentialSegmentedRender(
        segments,
        completedSegments,
        frameDataList,
        settings,
        { ssWidth, ssHeight, fps, videoBitrate, quality, width, height },
        config.ffmpegPath,
        checkCancelled,
        (framesWritten) => {
          emitUpdate({ progress: Math.round(5 + 85 * framesWritten / total) });
        },
        (segmentIndex) => {
          completedSegments.add(segmentIndex);
          currentManifest.completedSegments = Array.from(completedSegments);
          writeManifest(tmpDir!, currentManifest);
        },
      );

      await concatSegmentsWithAudio(
        segments,
        audioFilePath,
        outputPath,
        videoBitrate,
        renderRange.startSec,
        renderRange.durationSec,
        config.ffmpegPath,
      );

      cleanupDir(tmpDir);
      tmpDir = null;

      emitUpdate({ status: 'done', progress: 100, outputPath });
      return;
    }

    // Step 5: Initialize worker pool (once, reused across all segments)
    const isTsx = import.meta.url.endsWith('.ts');
    const workerUrl = new URL(
      isTsx ? './frameWorkerBootstrap.js' : './frameWorker.js',
      import.meta.url,
    );
    const workerExecArgv: string[] = [];

    const reorderBuffer = new Map<number, Uint8Array>();
    const frameEmitter = new EventEmitter();
    frameEmitter.setMaxListeners(0);

    await Promise.all(
      Array.from({ length: numWorkers }, () => {
        const w = new ThreadWorker(workerUrl, { execArgv: workerExecArgv });
        threadWorkers.push(w);

        return new Promise<void>((resolve, reject) => {
          w.on('message', (m: { type: string; frameIndex?: number; buffer?: ArrayBuffer }) => {
            if (m.type === 'ready') {
              resolve();
            } else if (m.type === 'requestToken') {
              const frameIndex = Number.isFinite(m.frameIndex) ? m.frameIndex! : Number.MAX_SAFE_INTEGER;
              void acquireToken(frameIndex).then(() => {
                w.postMessage({ type: 'tokenGranted' });
              });
            } else if (m.type === 'frame') {
              reorderBuffer.set(m.frameIndex!, new Uint8Array(m.buffer!));
              frameEmitter.emit('frame');
            }
            // 'canvasCleared' is handled in clearWorkerCanvases via a one-shot listener
          });
          w.on('error', (err) => {
            reject(err);
            frameEmitter.emit('workerError', err);
          });

          w.postMessage({
            type: 'init',
            ssWidth, ssHeight, fps, sensitivity: settings.sensitivity, smoothing: settings.smoothing, layers, transform, backgroundColor,
            removeWatermark: !!removeWatermark,
            timelineMode: !!timelineMode,
          });
        });
      }),
    );

    // Step 6: Pre-simulate stateful effects to capture states at all segment/chunk boundaries
    // Only needed when effects carry state across frames (fire, smoke, etc.)
    const emptyStateGrid = (): Array<Record<string, EffectState>> =>
      Array.from({ length: numWorkers }, (): Record<string, EffectState> => ({}));
    let presimBoundaryStates = segments.map(emptyStateGrid);
    let presimWarmupStartStates = segments.map(emptyStateGrid);

    if (hasStatefulEffects) {
      const presimPath = join(tmpDir, 'checkpoints', 'presim.json');
      if (currentManifest.presimDone && existsSync(presimPath)) {
        const saved = JSON.parse(readFileSync(presimPath, 'utf8')) as {
          boundaryStates: Array<Array<Record<string, EffectState>>>;
          warmupStartStates: Array<Array<Record<string, EffectState>>>;
        };
        presimBoundaryStates = saved.boundaryStates;
        presimWarmupStartStates = saved.warmupStartStates;
      } else {
        const result = runPreSimulation(segments, numWorkers, frameDataList, layers, settings.sensitivity, settings.smoothing, ssWidth, ssHeight);
        presimBoundaryStates = result.boundaryStates;
        presimWarmupStartStates = result.warmupStartStates;
        mkdirSync(dirname(presimPath), { recursive: true });
        writeFileSync(presimPath, JSON.stringify({
          boundaryStates: presimBoundaryStates,
          warmupStartStates: presimWarmupStartStates,
        }), 'utf8');
        currentManifest.presimDone = true;
        writeManifest(tmpDir, currentManifest);
      }
    }

    emitUpdate({ progress: 5 });

    // Step 7: Render each segment to a temp file
    let lastRenderedSegIdx = -1;
    let renderedFramesDone = 0;
    for (let s = 0; s < segments.length; s++) {
      checkCancelled();

      if (completedSegments.has(s)) {
        renderedFramesDone += segments[s].endFrame - segments[s].startFrame;
        emitUpdate({ progress: Math.round(5 + 85 * renderedFramesDone / total) });
        continue;
      }

      // Clear canvas trail from previous segment (workers are reused).
      // Only clear if this isn't the very first segment we're actually rendering.
      if (lastRenderedSegIdx >= 0) {
        await clearWorkerCanvases(threadWorkers);
      }
      lastRenderedSegIdx = s;
      resetTokenWindow(segments[s].startFrame);

      await renderSegmentToFile(
        segments[s],
        frameDataList,
        threadWorkers,
        numWorkers,
        presimBoundaryStates[s],
        presimWarmupStartStates[s],
        reorderBuffer,
        frameEmitter,
        releaseToken,
        { ssWidth, ssHeight, fps, videoBitrate, quality, width, height },
        config.ffmpegPath,
        checkCancelled,
        renderedFramesDone,
        (framesWritten) => {
          emitUpdate({ progress: Math.round(5 + 85 * framesWritten / total) });
        },
      );

      renderedFramesDone += segments[s].endFrame - segments[s].startFrame;
      completedSegments.add(s);
      currentManifest.completedSegments = Array.from(completedSegments);
      writeManifest(tmpDir, currentManifest);
    }

    // Step 8: Terminate workers, concat segments with audio
    await Promise.all(threadWorkers.map(w => w.terminate()));
    threadWorkers = [];

    await concatSegmentsWithAudio(
      segments,
      audioFilePath,
      outputPath,
      videoBitrate,
      renderRange.startSec,
      renderRange.durationSec,
      config.ffmpegPath,
    );

    // Step 9: Cleanup temp files
    cleanupDir(tmpDir);
    tmpDir = null;

    emitUpdate({ status: 'done', progress: 100, outputPath });
  } catch (err) {
    // Terminate workers
    await Promise.allSettled(threadWorkers.map(w => w.terminate()));
    threadWorkers = [];

    // Unblock any workers waiting for a token so they don't hang
    inflightTokens = maxInflightFrames;
    for (const request of pendingTokenRequests.splice(0)) {
      request.resolve();
    }

    if (signal?.aborted) {
      emitUpdate({ status: 'cancelled' });
    } else {
      emitUpdate({ status: 'error', error: String(err) });
    }
    throw err;
  }
}
