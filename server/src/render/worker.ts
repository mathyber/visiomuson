import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import os from 'os';
import { Worker as ThreadWorker } from 'worker_threads';
import { EventEmitter } from 'events';
import { decodeAudioFile, analyzeAudio } from './analyzer.js';
import type { RenderSettings } from './renderer.js';
import { queue } from './queue.js';
import { config } from '../config.js';

export type { RenderSettings };

/**
 * How many frames to render (and discard) before a worker's real chunk
 * to warm up the canvas trail state. With trailAlpha ≈ 0.978 at 30 fps,
 * 10 frames reduce the "blank canvas" residual to < 1e-20 — effectively zero.
 */
const WARMUP_FRAMES = 10;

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
): Promise<void> {
  try {
    queue.update(jobId, { status: 'processing', progress: 0 });

    // Step 1: Decode audio
    const { pcm, sampleRate } = await decodeAudioFile(audioFilePath);

    // Step 2: Analyze audio — produces one AudioData per frame
    const frameDataList = analyzeAudio(
      pcm,
      sampleRate,
      settings.fps,
      settings.sensitivity,
      settings.smoothing,
    );

    queue.update(jobId, { progress: 5 });

    const { width, height, fps, layers, transform, backgroundColor, videoBitrate, quality, removeWatermark } = settings;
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

    const ffmpeg = spawn(config.ffmpegPath, ffmpegArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    ffmpeg.stdout.pipe(process.stdout);
    ffmpeg.stderr.pipe(process.stderr);
    ffmpeg.stdin.on('error', () => {});

    let ffmpegExited = false;
    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpeg.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ffmpeg.on('close', (code) => {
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

    const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, 6));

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
    const threadWorkers: ThreadWorker[] = [];
    await Promise.all(
      Array.from({ length: numWorkers }, () => {
        const w = new ThreadWorker(workerUrl, { execArgv: workerExecArgv });
        threadWorkers.push(w);

        return new Promise<void>((resolve, reject) => {
          w.on('message', (m: { type: string; frameIndex?: number; buffer?: ArrayBuffer }) => {
            if (m.type === 'ready') {
              resolve();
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
          });
        });
      }),
    );

    // Step 5b: Dispatch one chunk per worker
    const chunkSize = Math.ceil(total / numWorkers);
    let dispatchedWorkers = 0;

    for (let k = 0; k < numWorkers; k++) {
      const start = k * chunkSize;
      if (start >= total) break;

      const end = Math.min(start + chunkSize, total);
      const warmupStart = Math.max(0, start - WARMUP_FRAMES);

      threadWorkers[k].postMessage({
        type: 'renderChunk',
        warmupFrames: frameDataList.slice(warmupStart, start),
        frames: frameDataList.slice(start, end),
        startIndex: start,
      });
      dispatchedWorkers++;
    }

    // Step 5c: Drain reorder buffer → FFmpeg stdin in frame order
    while (nextToWrite < total && !ffmpegExited) {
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

      // Write to FFmpeg stdin, respecting backpressure
      const canContinue = ffmpeg.stdin.write(frame);
      if (!canContinue && !ffmpegExited) {
        await new Promise<void>((resolve) => {
          const onDrain = () => { ffmpeg.removeListener('close', onClose); resolve(); };
          const onClose = () => { ffmpeg.stdin.removeListener('drain', onDrain); resolve(); };
          ffmpeg.stdin.once('drain', onDrain);
          ffmpeg.once('close', onClose);
        });
      }

      const progress = Math.round(5 + 90 * nextToWrite / total);
      queue.update(jobId, { progress });
    }

    // Step 6: Cleanup workers, close stdin, wait for FFmpeg
    await Promise.all(threadWorkers.map(w => w.terminate()));

    ffmpeg.stdin.end();
    await ffmpegDone;

    queue.update(jobId, { status: 'done', progress: 100, outputPath });
  } catch (err) {
    queue.update(jobId, { status: 'error', error: String(err) });
    throw err;
  }
}
