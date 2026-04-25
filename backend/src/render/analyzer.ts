import { spawn } from 'child_process';
import { config } from '../config.js';
import { analyzeFrameFromSamples, createAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';

import type { AudioData } from '@shared/audioData.js';
export type { AudioData };

const PREVIEW_ANALYSIS_FPS = 30;

function cloneForRenderFrame(
  source: AudioData,
  renderFps: number,
  renderTimeMs: number,
  analysisTimeMs: number,
  repeat: boolean,
): AudioData {
  const timeSinceLastBeat = Math.max(0, source.timeSinceLastBeat + renderTimeMs - analysisTimeMs);
  const beatIntervalMs = source.bpm > 0 ? 60000 / source.bpm : 0;
  const beatPhase = beatIntervalMs > 0
    ? (((timeSinceLastBeat % beatIntervalMs) + beatIntervalMs) % beatIntervalMs) / beatIntervalMs
    : source.beatPhase;

  return {
    ...source,
    deltaTime: 1 / renderFps,
    timeSinceLastBeat,
    beatPhase,
    isBeat: repeat ? false : source.isBeat,
    feltHit: repeat ? false : source.feltHit,
    feltHitStrength: repeat ? 0 : source.feltHitStrength,
  };
}

/**
 * Analyze raw mono PCM audio and return one AudioData per video frame.
 *
 * Server render intentionally emulates the live preview path:
 * - preview renders/analyzes at 30 fps;
 * - WebAudio AnalyserNode exposes the latest trailing FFT window, not a
 *   window centered on the video frame.
 *
 * For higher-fps exports we map the 30 fps analysis stream onto video frames
 * and suppress one-shot events on duplicate mapped frames.
 */
export function analyzeAudio(
  audioData: Float32Array,
  sampleRate: number,
  renderFps: number,
  beatMinLevel = DEFAULT_BEAT_MIN_LEVEL,
): AudioData[] {
  const durationSec = audioData.length / sampleRate;
  const totalAnalysisFrames = Math.ceil(durationSec * PREVIEW_ANALYSIS_FPS);
  const analysisFrames: AudioData[] = new Array(totalAnalysisFrames);
  const state = createAnalyzerState();
  const frameSamples = new Float32Array(FFT_SIZE);

  for (let i = 0; i < totalAnalysisFrames; i++) {
    const endSample = Math.round(((i + 1) / PREVIEW_ANALYSIS_FPS) * sampleRate);
    const start = endSample - FFT_SIZE;
    for (let k = 0; k < FFT_SIZE; k++) {
      const idx = start + k;
      frameSamples[k] = idx >= 0 && idx < audioData.length ? audioData[idx] : 0;
    }
    analysisFrames[i] = analyzeFrameFromSamples(
      frameSamples,
      sampleRate,
      PREVIEW_ANALYSIS_FPS,
      1,
      0,
      state,
      beatMinLevel,
    );
  }

  const totalRenderFrames = Math.ceil(durationSec * renderFps);
  const results: AudioData[] = new Array(totalRenderFrames);
  let previousAnalysisIndex = -1;
  for (let i = 0; i < totalRenderFrames; i++) {
    const renderTimeSec = i / renderFps;
    const analysisIndex = Math.max(
      0,
      Math.min(totalAnalysisFrames - 1, Math.floor(renderTimeSec * PREVIEW_ANALYSIS_FPS)),
    );
    const repeat = analysisIndex === previousAnalysisIndex;
    results[i] = cloneForRenderFrame(
      analysisFrames[analysisIndex],
      renderFps,
      renderTimeSec * 1000,
      ((analysisIndex + 1) / PREVIEW_ANALYSIS_FPS) * 1000,
      repeat,
    );
    previousAnalysisIndex = analysisIndex;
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
