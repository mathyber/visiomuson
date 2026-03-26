import { spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Image } from '@napi-rs/canvas';
import { decodeAudioFile, analyzeAudio } from './analyzer.js';
import { renderFrame } from './renderer.js';
import type { RenderSettings } from './renderer.js';
import { preloadFonts } from './fonts.js';
import { queue } from './queue.js';
import { config } from '../config.js';
// SKRSContext2D is the concrete context type returned by @napi-rs/canvas getContext('2d')
import type { SKRSContext2D } from '@napi-rs/canvas';

export type { RenderSettings };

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

    const { width, height, fps, layers, transform, backgroundColor, videoBitrate, quality } = settings;
    const total = frameDataList.length;

    // Step 2.5: Pre-load fonts and images
    await preloadFonts(layers);

    const preloadedImages = new Map<string, Image>();
    for (const layer of layers) {
      if (layer.layerType === 'image' && layer.imageDataUrl) {
        try {
          const img = await loadImage(layer.imageDataUrl);
          preloadedImages.set(layer.id, img);
        } catch {
          // skip layers with invalid/unloadable images
        }
      }
    }

    // Step 3: Create canvas — 2× supersampling for ultra quality
    const ssScale = quality === 'ultra' ? 2 : 1;
    const ssWidth  = width  * ssScale;
    const ssHeight = height * ssScale;
    const canvas = createCanvas(ssWidth, ssHeight);
    const ctx: SKRSContext2D = canvas.getContext('2d');
    (ctx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';

    // Ensure output directory exists
    mkdirSync(dirname(outputPath), { recursive: true });

    // Step 4: Spawn FFmpeg
    const ffmpegArgs = [
      '-y',
      // Video input from pipe (may be 2× size when supersampling)
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${ssWidth}x${ssHeight}`,
      '-r', toFfmpegRate(fps),
      '-i', 'pipe:0',
      // Audio input from file
      '-i', audioFilePath,
      // Video encoding — cpu-used: 2=ultra quality, 4=high, 6=fast
      '-c:v', 'libvpx-vp9',
      '-b:v', `${videoBitrate}`,
      '-cpu-used', quality === 'ultra' ? '2' : '4',
      '-row-mt', '1',
      // Lanczos downscale when supersampling — produces the final target resolution
      ...(ssScale > 1 ? ['-vf', `scale=${width}:${height}:flags=lanczos`] : []),
      '-pix_fmt', 'yuv420p',
      // Audio encoding
      '-c:a', 'libopus',
      '-b:a', '192k',
      '-shortest',
      outputPath,
    ];

    const ffmpeg = spawn(config.ffmpegPath, ffmpegArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    ffmpeg.stdout.pipe(process.stdout);
    ffmpeg.stderr.pipe(process.stderr);
    // Suppress write-after-close errors on stdin — ffmpegDone rejection handles them
    ffmpeg.stdin.on('error', () => {});

    let ffmpegExited = false;
    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpeg.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ffmpeg.on('close', (code) => {
        ffmpegExited = true;
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg exited with code ${code}`));
        }
      });
    });
    // Prevent unhandled rejection while we're still in the frame loop
    ffmpegDone.catch(() => {});

    // Step 5: Render frames and pipe to FFmpeg stdin
    // Use default trail alpha (bgAlpha=0 means auto-compute from fps)
    for (let i = 0; i < total; i++) {
      if (ffmpegExited) break; // FFmpeg died — stop feeding frames

      renderFrame(
        frameDataList[i],
        ssWidth,
        ssHeight,
        fps,
        layers,
        transform,
        backgroundColor,
        0, // bgAlpha=0 triggers auto trail alpha
        ctx,
        preloadedImages,
      );

      // canvas.data() returns raw RGBA pixel buffer matching -pix_fmt rgba
      const rawFrame = canvas.data();

      // Write to FFmpeg stdin, respecting backpressure
      const canContinue = ffmpeg.stdin.write(rawFrame);
      if (!canContinue && !ffmpegExited) {
        // Wait for drain OR ffmpeg exit — whichever comes first
        await new Promise<void>((resolve) => {
          const onDrain = () => { ffmpeg.removeListener('close', onClose); resolve(); };
          const onClose = () => { ffmpeg.stdin.removeListener('drain', onDrain); resolve(); };
          ffmpeg.stdin.once('drain', onDrain);
          ffmpeg.once('close', onClose);
        });
      }

      // Update progress between 5% and 95%
      const progress = Math.round(5 + 90 * (i + 1) / total);
      queue.update(jobId, { progress });
    }

    // Step 6: Close stdin and wait for FFmpeg to finish
    ffmpeg.stdin.end();
    await ffmpegDone;

    queue.update(jobId, { status: 'done', progress: 100, outputPath });
  } catch (err) {
    queue.update(jobId, { status: 'error', error: String(err) });
    throw err;
  }
}
