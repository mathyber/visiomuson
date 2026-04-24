import { spawn } from 'child_process';
import { config } from '../config.js';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';

import type { AudioData } from '@shared/audioData.js';
export type { AudioData };

/**
 * Analyze raw mono PCM audio and return one AudioData per video frame.
 */
export function analyzeAudio(
  audioData: Float32Array,
  sampleRate: number,
  fps: number,
  beatMinLevel = DEFAULT_BEAT_MIN_LEVEL,
): AudioData[] {
  const totalFrames = Math.ceil((audioData.length / sampleRate) * fps);
  const results: AudioData[] = new Array(totalFrames);
  const state = createAnalyzerState();
  const frameSamples = new Float32Array(FFT_SIZE);

  for (let i = 0; i < totalFrames; i++) {
    const centerSample = Math.round(((i + 0.5) / fps) * sampleRate);
    const start = centerSample - FFT_SIZE / 2;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audioData.length ? audioData[idx] : 0;
    }
    results[i] = analyzeFrameFromSamples(frameSamples, sampleRate, fps, 1, 0, state, beatMinLevel);
  }

  return results;
}

/**
 * Decode an audio file to raw mono f32le PCM at 48kHz using ffmpeg.
 */
export async function decodeAudioFile(
  filePath: string,
): Promise<{ pcm: Float32Array; sampleRate: number; duration: number }> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(config.ffmpegPath, [
      '-i', filePath,
      '-ac', '1',
      '-ar', '48000',
      '-f', 'f32le',
      'pipe:1',
    ]);

    const chunks: Buffer[] = [];

    ffmpeg.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });

    ffmpeg.stderr.on('data', () => {
      // Suppress ffmpeg stderr — it's mostly informational
    });

    ffmpeg.on('error', (err) => {
      reject(new Error(`FFmpeg spawn error: ${err.message}`));
    });

    ffmpeg.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${code}`));
        return;
      }

      const buffer = Buffer.concat(chunks);
      // Each f32le sample is 4 bytes
      const pcm = new Float32Array(
        buffer.buffer,
        buffer.byteOffset,
        buffer.byteLength / 4,
      );

      const sampleRate = 48000;
      const duration = pcm.length / sampleRate;

      resolve({ pcm, sampleRate, duration });
    });
  });
}
