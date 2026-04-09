import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import os from 'os';
import { Worker as ThreadWorker } from 'worker_threads';
import { EventEmitter } from 'events';
import { decodeAudioFile, analyzeAudio } from './analyzer.js';
import type { RenderSettings } from './renderer.js';
import { config } from '../config.js';
import { createEffectInstance, STATEFUL_EFFECT_NAMES, type EffectName } from '@shared/effects/registry.js';
import type { EffectState } from '@shared/effects/BaseEffect.js';
import { getPalette } from './palettes.js';
import type { PaletteName } from './palettes.js';

export type { RenderSettings };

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

export async function runRenderJob(
  jobId: string,
  audioFilePath: string,
  settings: RenderSettings,
  outputPath: string,
  signal?: AbortSignal,
  options?: RunRenderJobOptions,
): Promise<void> {
  void jobId;
  const emitUpdate = (patch: RenderWorkerPatch) => options?.onUpdate?.(patch);
  const checkCancelled = () => {
    if (signal?.aborted) throw new Error('cancelled');
  };

  let ffmpeg: ReturnType<typeof spawn> | null = null;
  let threadWorkers: ThreadWorker[] = [];

  // Backpressure semaphore — declared at function scope so catch block can release tokens
  const MAX_INFLIGHT_FRAMES = Number(process.env.MAX_INFLIGHT_FRAMES ?? 60);
  let inflightTokens = MAX_INFLIGHT_FRAMES;
  const tokenEmitter = new EventEmitter();
  tokenEmitter.setMaxListeners(0);

  function acquireToken(): Promise<void> {
    if (inflightTokens > 0) {
      inflightTokens--;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      tokenEmitter.once('release', function retry() {
        if (inflightTokens > 0) {
          inflightTokens--;
          resolve();
        } else {
          tokenEmitter.once('release', retry);
        }
      });
    });
  }

  function releaseToken(): void {
    inflightTokens++;
    tokenEmitter.emit('release');
  }

  try {
    emitUpdate({ status: 'processing', progress: 0 });

    // Step 1: Decode audio
    const { pcm, sampleRate } = await decodeAudioFile(audioFilePath);
    checkCancelled();

    // Step 2: Analyze audio — produces one AudioData per frame
    const frameDataList = analyzeAudio(
      pcm,
      sampleRate,
      settings.fps,
      settings.sensitivity,
      settings.smoothing,
    );
    checkCancelled();

    emitUpdate({ progress: 5 });

    const { width, height, fps, layers, transform, backgroundColor, videoBitrate, quality, removeWatermark, timelineMode } = settings;
    const total = frameDataList.length;

    // Step 3: Supersampling scale for ultra quality
    const ssScale = quality === 'ultra' ? 2 : 1;
    const ssWidth  = width  * ssScale;
    const ssHeight = height * ssScale;

    // Ensure output directory exists
    mkdirSync(dirname(outputPath), { recursive: true });

    // Step 4: Spawn FFmpeg
    const ffmpegArgs = [
      '-y',
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${ssWidth}x${ssHeight}`,
      '-r', toFfmpegRate(fps),
      '-i', 'pipe:0',
      '-i', audioFilePath,
      '-c:v', 'libx264',
      '-b:v', `${videoBitrate}`,
      '-preset', quality === 'ultra' ? 'slow' : 'fast',
      ...(ssScale > 1 ? ['-vf', `scale=${width}:${height}:flags=lanczos`] : []),
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      outputPath,
    ];

    ffmpeg = spawn(config.ffmpegPath, ffmpegArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    ffmpeg.stdout!.pipe(process.stdout);
    ffmpeg.stderr!.pipe(process.stderr);
    ffmpeg.stdin!.on('error', () => {});

    let ffmpegExited = false;
    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpeg!.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ffmpeg!.on('close', (code) => {
        ffmpegExited = true;
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}`));
      });
    });
    ffmpegDone.catch(() => {});

    // Step 5: Parallel frame rendering via worker_threads
    //
    // Strategy: divide frames into N contiguous chunks, one per worker.
    // Each worker renders its chunk sequentially (preserving canvas trail state),
    // preceded by WARMUP_FRAMES to reach steady state from a blank canvas.
    // The main thread collects frames via a reorder buffer and pipes them to
    // FFmpeg in order.

    const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, config.renderFrameWorkers));

    // Resolve the worker script path for both dev (tsx .ts) and prod (node .js).
    // In dev, a plain-JS bootstrap registers tsx/esm via Node's register() API,
    // then imports frameWorker.ts. The bootstrap runs without any tsx loader so
    // it can register tsx cleanly.
    const isTsx = import.meta.url.endsWith('.ts');
    const workerUrl = new URL(
      isTsx ? './frameWorkerBootstrap.js' : './frameWorker.js',
      import.meta.url,
    );
    // Workers inherit process.execArgv which may contain tsx's --loader or
    // --import flags. Passing them into a fresh worker causes tsx to throw
    // "must be loaded with --import instead of --loader". Clear execArgv
    // entirely; the dev bootstrap re-registers tsx via Node's register() API.
    const workerExecArgv: string[] = [];

    // Reorder buffer — frames arrive out of order, must pipe in order
    const reorderBuffer = new Map<number, Uint8Array>();
    let nextToWrite = 0;
    const frameEmitter = new EventEmitter();
    frameEmitter.setMaxListeners(0);

    // Step 5a: Initialize worker pool
    await Promise.all(
      Array.from({ length: numWorkers }, () => {
        const w = new ThreadWorker(workerUrl, { execArgv: workerExecArgv });
        threadWorkers.push(w);

        return new Promise<void>((resolve, reject) => {
          w.on('message', (m: { type: string; frameIndex?: number; buffer?: ArrayBuffer }) => {
            if (m.type === 'ready') {
              resolve();
            } else if (m.type === 'requestToken') {
              void acquireToken().then(() => {
                w.postMessage({ type: 'tokenGranted' });
              });
            } else if (m.type === 'frame') {
              reorderBuffer.set(m.frameIndex!, new Uint8Array(m.buffer!));
              frameEmitter.emit('frame');
            }
          });
          w.on('error', (err) => {
            reject(err);
            frameEmitter.emit('workerError', err);
          });

          w.postMessage({
            type: 'init',
            ssWidth, ssHeight, fps, layers, transform, backgroundColor,
            removeWatermark: !!removeWatermark,
            timelineMode: !!timelineMode,
          });
        });
      }),
    );

    // Step 5b: Pre-simulate stateful effects to capture states at chunk boundaries.
    //
    // Stateful effects (fire, smoke, etc.) maintain internal state across frames.
    // Each parallel worker starts with fresh instances, creating visible seams at
    // chunk boundaries. We fix this by:
    //   1. Simulating the effect state through all frames in the main thread (fast,
    //      no canvas — just the math inside each effect's tick() method).
    //   2. Capturing the state at each chunk's start frame.
    //   3. Passing those states to workers, which apply them before warmup AND
    //      restore them after warmup (warmup advances state; we reset it so real
    //      frames start from exactly the right point in time).

    const chunkSize = Math.ceil(total / numWorkers);

    const lw = 1920;
    const lh = Math.round(ssHeight / (ssWidth / lw));

    const hasStatefulEffects = layers.some(l =>
      STATEFUL_EFFECT_NAMES.has((l.effect ?? '') as EffectName)
    );

    // chunkBoundaryStates[k] = effect states at the first frame of chunk k (post-warmup restore target)
    const chunkBoundaryStates: Array<Record<string, EffectState>> = Array.from(
      { length: numWorkers }, () => ({})
    );
    // chunkWarmupStartStates[k] = effect states at the start of worker k's warmup window.
    // Using the correct warmup-origin state ensures warmup follows the exact same particle
    // trajectory as the pre-simulation, so the canvas glow is in the right positions.
    const chunkWarmupStartStates: Array<Record<string, EffectState>> = Array.from(
      { length: numWorkers }, () => ({})
    );

    if (hasStatefulEffects && numWorkers > 1) {
      // Build per-effect-type sim instances (matching the singleton pattern in effectInstances)
      const simInstances = new Map<EffectName, ReturnType<typeof createEffectInstance>>();
      for (const layer of layers) {
        const eName = (layer.effect ?? '') as EffectName;
        if (STATEFUL_EFFECT_NAMES.has(eName) && !simInstances.has(eName)) {
          simInstances.set(eName, createEffectInstance(eName));
        }
      }

      // Pre-compute the warmup-start frame index for each worker.
      // warmupSize is not yet computed here; derive it inline (same formula used below).
      const warmupSizeForSim = Math.min(
        Math.ceil(WARMUP_FRAMES_STATEFUL * fps / 30),
        chunkSize,
      );
      const warmupStartFrameForWorker = (k: number): number =>
        Math.max(0, k * chunkSize - warmupSizeForSim);

      for (let frame = 0; frame < total; frame++) {
        const chunkIdx = Math.min(Math.floor(frame / chunkSize), numWorkers - 1);

        // Capture chunk-boundary state (before ticking frame `chunkStart`).
        // This is the post-warmup restore target for worker chunkIdx.
        if (frame === chunkIdx * chunkSize) {
          for (const [eName, inst] of simInstances) {
            const state = inst.getState();
            if (state) chunkBoundaryStates[chunkIdx][eName] = state;
          }
        }

        // Capture warmup-start states for workers whose warmup begins at this frame
        // (warmupStart > 0 only; frame-0 case is handled after tick below).
        for (let k = 1; k < numWorkers; k++) {
          const ws = warmupStartFrameForWorker(k);
          if (ws > 0 && frame === ws) {
            for (const [eName, inst] of simInstances) {
              const state = inst.getState();
              if (state) chunkWarmupStartStates[k][eName] = state;
            }
          }
        }

        // Tick all stateful effects (no canvas needed)
        const frameData = frameDataList[frame];
        for (const layer of layers) {
          const eName = (layer.effect ?? '') as EffectName;
          const inst = simInstances.get(eName);
          if (inst) {
            const colors = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
              ? layer.customPalette
              : getPalette(layer.palette as PaletteName);
            inst.tick(frameData, lw, lh, colors);
          }
        }

        // After the very first tick, particle arrays are populated (initParticles ran).
        // Capture this as the warmup-start state for any worker whose warmup begins at
        // frame 0. This ensures worker 0 and those workers use the same random seed as
        // the pre-simulation, so their trajectories — and the canvas glow — match.
        if (frame === 0) {
          for (let k = 0; k < numWorkers; k++) {
            if (warmupStartFrameForWorker(k) === 0) {
              for (const [eName, inst] of simInstances) {
                const state = inst.getState();
                if (state) chunkWarmupStartStates[k][eName] = state;
              }
            }
          }
        }
      }
    }

    // Determine warmup size: stateful effects need more frames to rebuild the canvas trail.
    // WARMUP_FRAMES_STATEFUL is calibrated at 30 fps; scale linearly with fps so the
    // trail reaches the same visual steady state regardless of render frame rate.
    // Cap at chunkSize: all workers then do the same amount of warmup renders, so they
    // all start producing real frames at roughly the same time — keeping the reorder
    // buffer bounded and preventing memory pressure at high frame rates.
    const warmupSize = hasStatefulEffects
      ? Math.min(Math.ceil(WARMUP_FRAMES_STATEFUL * fps / 30), chunkSize)
      : WARMUP_FRAMES;

    let dispatchedWorkers = 0;

    for (let k = 0; k < numWorkers; k++) {
      const start = k * chunkSize;
      if (start >= total) break;

      const end = Math.min(start + chunkSize, total);
      const warmupStart = Math.max(0, start - warmupSize);
      const initialEffectStates = chunkBoundaryStates[k];
      const warmupStartStates = chunkWarmupStartStates[k];

      threadWorkers[k].postMessage({
        type: 'renderChunk',
        warmupFrames: frameDataList.slice(warmupStart, start),
        frames: frameDataList.slice(start, end),
        startIndex: start,
        initialEffectStates: Object.keys(initialEffectStates).length > 0 ? initialEffectStates : undefined,
        warmupStartEffectStates: Object.keys(warmupStartStates).length > 0 ? warmupStartStates : undefined,
      });
      dispatchedWorkers++;
    }

    // Step 5c: Drain reorder buffer → FFmpeg stdin in frame order
    while (nextToWrite < total && !ffmpegExited) {
      checkCancelled();

      if (!reorderBuffer.has(nextToWrite)) {
        // Wait for the next frame (or a worker error)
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
      releaseToken();

      // Write to FFmpeg stdin, respecting backpressure
      const canContinue = ffmpeg.stdin!.write(frame);
      if (!canContinue && !ffmpegExited) {
        await new Promise<void>((resolve) => {
          const onDrain = () => { ffmpeg!.removeListener('close', onClose); resolve(); };
          const onClose = () => { ffmpeg!.stdin!.removeListener('drain', onDrain); resolve(); };
          ffmpeg!.stdin!.once('drain', onDrain);
          ffmpeg!.once('close', onClose);
        });
      }

      const progress = Math.round(5 + 90 * nextToWrite / total);
      emitUpdate({ progress });
    }

    // Step 6: Cleanup workers, close stdin, wait for FFmpeg
    await Promise.all(threadWorkers.map(w => w.terminate()));

    ffmpeg.stdin!.end();
    await ffmpegDone;

    emitUpdate({ status: 'done', progress: 100, outputPath });
  } catch (err) {
    // Kill FFmpeg and worker threads on any error/cancellation
    if (ffmpeg && !ffmpeg.killed) {
      ffmpeg.stdin?.destroy();
      ffmpeg.kill();
    }
    await Promise.allSettled(threadWorkers.map(w => w.terminate()));
    // Unblock any workers waiting for a token so they don't hang
    inflightTokens = MAX_INFLIGHT_FRAMES;
    tokenEmitter.emit('release');

    if (signal?.aborted) {
      emitUpdate({ status: 'cancelled' });
    } else {
      emitUpdate({ status: 'error', error: String(err) });
    }
    throw err;
  }
}
