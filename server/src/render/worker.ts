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

    const { width, height, fps, layers, transform, backgroundColor, videoBitrate } = settings;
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

    // Step 3: Create canvas
    const canvas = createCanvas(width, height);
    const ctx: SKRSContext2D = canvas.getContext('2d');

    // Ensure output directory exists
    mkdirSync(dirname(outputPath), { recursive: true });

    // Step 4: Spawn FFmpeg
    const ffmpegArgs = [
      '-y',
      // Video input from pipe
      '-f', 'rawvideo',
      '-pix_fmt', 'rgba',
      '-s', `${width}x${height}`,
      '-r', String(fps),
      '-i', 'pipe:0',
      // Audio input from file
      '-i', audioFilePath,
      // Video encoding
      '-c:v', 'libvpx-vp9',
      '-b:v', `${videoBitrate}`,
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

    const ffmpegDone = new Promise<void>((resolve, reject) => {
      ffmpeg.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ffmpeg.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg exited with code ${code}`));
        }
      });
    });

    // Step 5: Render frames and pipe to FFmpeg stdin
    // Use default trail alpha (bgAlpha=0 means auto-compute from fps)
    for (let i = 0; i < total; i++) {
      renderFrame(
        frameDataList[i],
        width,
        height,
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
      if (!canContinue) {
        await new Promise<void>((resolve) => ffmpeg.stdin.once('drain', resolve));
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
