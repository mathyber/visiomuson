import { Muxer, ArrayBufferTarget } from 'webm-muxer';
import { SpectrumBars } from '../visualizer/effects/SpectrumBars.js';
import { Waveform } from '../visualizer/effects/Waveform.js';
import { CircularSpectrum } from '../visualizer/effects/CircularSpectrum.js';
import { getPalette } from '../visualizer/palettes.js';
import type { BaseEffect } from '../visualizer/BaseEffect.js';
import type { EffectName } from '../visualizer/VisualizerEngine.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';

// ── Types ────────────────────────────────────────────────────

type InitMsg = {
  type: 'init';
  canvas: OffscreenCanvas;
  width: number; height: number; fps: number; totalFrames: number;
  videoBitrate: number;
  audioSampleRate: number; audioChannels: number;
  layers: Layer[]; transform: EffectTransform; backgroundColor: string;
};
type FrameMsg    = { type: 'frame'; frameIndex: number; audioData: AudioData };
type AudioPCMMsg = { type: 'audioPCM'; left: Float32Array; right: Float32Array; sampleRate: number; numFrames: number };
type WorkerInMsg = InitMsg | FrameMsg | AudioPCMMsg;

// ── Render state ──────────────────────────────────────────────

// Match display-canvas trail at 60fps (keeps 15% per frame) for any record fps
function trailAlpha(fps: number): number { return 1 - Math.pow(0.15, 60 / fps); }

const EFFECTS: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
};

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvas: OffscreenCanvas | null = null;
let width = 0, height = 0, fps = 30, totalFrames = 0;
let bgAlpha = trailAlpha(30);
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let backgroundColor = '#0a0a0f';
let videoEncoder: VideoEncoder | null = null;
let audioEncoder: AudioEncoder | null = null;
let muxer: Muxer<ArrayBufferTarget> | null = null;
let framesEncoded = 0;
let audioReady = false;
let videoReady = false;

function applyTransform(
  c: OffscreenCanvasRenderingContext2D,
  t: EffectTransform,
  w: number,
  h: number,
): void {
  const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale, scaleX, scaleY } = t;
  const ox = (offsetX / 100) * (w / 2);
  const oy = (offsetY / 100) * (h / 2);
  c.translate(w / 2 + ox, h / 2 + oy);
  c.rotate((rotation * Math.PI) / 180);
  const sx = scale * scaleX * (mirrorX ? -1 : 1);
  const sy = scale * scaleY * (mirrorY ? -1 : 1);
  c.scale(sx, sy);
  c.translate(-w / 2, -h / 2);
}

function toRgba(color: string, alpha: number): string {
  const hex = color.trim().replace('#', '');
  const valid = hex.length === 3 || hex.length === 6;
  if (!valid) return `rgba(10, 10, 15, ${alpha})`;
  const full = hex.length === 3
    ? hex.split('').map(ch => ch + ch).join('')
    : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function renderScene(data: AudioData): void {
  if (!ctx) return;
  ctx.save();
  ctx.fillStyle = toRgba(backgroundColor, bgAlpha);
  ctx.fillRect(0, 0, width, height);
  for (const layer of layers) {
    if (layer.visible === false) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
      ? layer.customPalette
      : getPalette(layer.palette ?? 'neon');
    applyTransform(ctx, layerTransform, width, height);
    applyTransform(ctx, globalTransform, width, height);
    EFFECTS[layer.effect as EffectName]?.draw(ctx, data, width, height, palette);
    ctx.restore();
  }
  ctx.restore();
}

function tryFinalize(): void {
  if (!audioReady || !videoReady || !muxer) return;
  try {
    muxer.finalize();
    const buffer = (muxer.target as ArrayBufferTarget).buffer;
    self.postMessage({ type: 'complete', buffer }, { transfer: [buffer] });
  } catch (err) {
    self.postMessage({ type: 'error', message: `Muxer finalize failed: ${err}` });
  }
}

// ── Message handler ───────────────────────────────────────────

self.onmessage = async (e: MessageEvent<WorkerInMsg>) => {
  const msg = e.data;

  switch (msg.type) {

    case 'init': {
      // Codec requires even dimensions
      width = msg.width % 2 === 0 ? msg.width : msg.width - 1;
      height = msg.height % 2 === 0 ? msg.height : msg.height - 1;
      fps = msg.fps; totalFrames = msg.totalFrames;
      bgAlpha = trailAlpha(fps);
      layers = msg.layers;
      globalTransform = msg.transform;
      backgroundColor = msg.backgroundColor;
      canvas = msg.canvas;
      ctx = canvas.getContext('2d');
      framesEncoded = 0; audioReady = false; videoReady = false;

      const target = new ArrayBufferTarget();
      muxer = new Muxer({
        target,
        video: { codec: 'V_VP9', width, height, frameRate: msg.fps },
        audio: { codec: 'A_OPUS', numberOfChannels: msg.audioChannels, sampleRate: msg.audioSampleRate },
        firstTimestampBehavior: 'offset',
      });

      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer!.addVideoChunk(chunk, meta),
        error: (err) => self.postMessage({ type: 'error', message: String(err) }),
      });
      videoEncoder.configure({
        codec: 'vp09.00.10.08',
        width, height,
        bitrate: msg.videoBitrate,
        framerate: msg.fps,
        hardwareAcceleration: 'prefer-software',
      });

      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer!.addAudioChunk(chunk, meta),
        error: (err) => self.postMessage({ type: 'error', message: String(err) }),
      });
      audioEncoder.configure({
        codec: 'opus',
        numberOfChannels: msg.audioChannels,
        sampleRate: msg.audioSampleRate,
        bitrate: 192_000,
      });
      break;
    }

    case 'frame': {
      if (!ctx || !videoEncoder || !canvas) break;
      renderScene(msg.audioData);

      const timestampUs = Math.round((msg.frameIndex / fps) * 1_000_000);
      const durationUs  = Math.round((1 / fps) * 1_000_000);
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      videoEncoder.encode(frame, { keyFrame: msg.frameIndex % (fps * 2) === 0 });
      frame.close();

      framesEncoded++;
      self.postMessage({ type: 'progress', framesEncoded, totalFrames });

      if (framesEncoded === totalFrames) {
        try {
          await videoEncoder.flush();
        } catch (err) {
          self.postMessage({ type: 'error', message: `Video encoder flush failed: ${err}` });
          break;
        }
        videoReady = true;
        tryFinalize();
      }
      break;
    }

    case 'audioPCM': {
      if (!audioEncoder) break;
      const { left, right, sampleRate, numFrames } = msg;
      const channels = 2;
      // Opus frame: 20ms = 960 samples @ 48kHz
      const chunkSize = Math.round(sampleRate * 0.02);

      try {
        for (let i = 0; i < numFrames; i += chunkSize) {
          const end    = Math.min(i + chunkSize, numFrames);
          const frames = end - i;
          const timestampUs = Math.round((i / sampleRate) * 1_000_000);

          // f32-planar: all ch0 samples then all ch1 samples
          const data = new Float32Array(frames * channels);
          data.set(left.subarray(i, end), 0);
          data.set(right.subarray(i, end), frames);

          const audioData = new AudioData({
            format: 'f32-planar',
            sampleRate,
            numberOfFrames: frames,
            numberOfChannels: channels,
            timestamp: timestampUs,
            data,
          });
          audioEncoder.encode(audioData);
          audioData.close();
        }

        await audioEncoder.flush();
      } catch (err) {
        self.postMessage({ type: 'error', message: `Audio encoding failed: ${err}` });
        break;
      }
      audioReady = true;
      tryFinalize();
      break;
    }
  }
};
