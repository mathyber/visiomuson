import { Muxer, ArrayBufferTarget } from 'webm-muxer';
import { getPalette } from '../visualizer/palettes.js';
import { effectInstances, type EffectName } from '@shared/effects/registry.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';
import { getFontDef, parseWoff2Url } from '../visualizer/fonts.js';
import { toRgba, trailAlpha, computeDrawRect, drawText, applyTransform } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';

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

const EFFECTS = effectInstances;

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let canvas: OffscreenCanvas | null = null;
let width = 0, height = 0, fps = 30, totalFrames = 0;
let bgAlpha = trailAlpha(30);
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let backgroundColor = '#0a0a0f';
let workingCanvas: OffscreenCanvas | null = null;
let workingCtx: OffscreenCanvasRenderingContext2D | null = null;
let videoEncoder: VideoEncoder | null = null;
let audioEncoder: AudioEncoder | null = null;
let muxer: Muxer<ArrayBufferTarget> | null = null;
let framesEncoded = 0;
let audioReady = false;
let videoReady = false;

const imageBitmapCache = new Map<string, ImageBitmap>();
const loadedFonts = new Set<string>();

// ── Helpers ───────────────────────────────────────────────────

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) { bmp.close(); imageBitmapCache.delete(id); }
  }
  for (const layer of newLayers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) continue;
    if (imageBitmapCache.has(layer.id)) continue;
    try {
      const resp = await fetch(layer.imageDataUrl);
      const blob = await resp.blob();
      const bmp = await createImageBitmap(blob);
      imageBitmapCache.set(layer.id, bmp);
    } catch { /* skip if image fails to load */ }
  }
}

async function syncFonts(newLayers: Layer[]): Promise<void> {
  for (const layer of newLayers) {
    if (layer.layerType !== 'text' || !layer.fontFamily) continue;
    const family = layer.fontFamily;
    if (loadedFonts.has(family)) continue;
    const font = getFontDef(family);
    if (!font || font.source === 'system') { loadedFonts.add(family); continue; }
    try {
      let src: string | null = null;
      if (font.source === 'builtin' && font.builtinFile) {
        src = `/fonts/${font.builtinFile}`;
      } else if (font.source === 'google' && font.googleCssUrl) {
        const css = await fetch(font.googleCssUrl).then(r => r.text());
        src = parseWoff2Url(css);
      }
      if (src) {
        const face = new FontFace(family, `url(${src})`);
        await face.load();
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      }
      loadedFonts.add(family);
    } catch {
      loadedFonts.add(family);
    }
  }
}

function renderScene(data: AudioData): void {
  if (!ctx) return;
  // Normalize to 1920 logical pixels — matches server renderer and VisualizerWorker
  const LW = 1920;
  const scale = width / LW;
  const lh = Math.round(height / scale);

  // Ensure working canvas matches current logical dimensions.
  if (!workingCanvas || workingCanvas.width !== LW || workingCanvas.height !== lh) {
    workingCanvas = new OffscreenCanvas(LW, lh);
    workingCtx = workingCanvas.getContext('2d')!;
    workingCtx.imageSmoothingQuality = 'high';
  }
  const wCtx = workingCtx!;

  // 1. Render background trail + all layers into working canvas (per-layer transforms only)
  wCtx.fillStyle = toRgba(backgroundColor, bgAlpha);
  wCtx.fillRect(0, 0, LW, lh);
  for (const layer of layers) {
    if (layer.visible === false || layer.opacity === 0) continue;
    wCtx.save();
    wCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    wCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    applyTransform(wCtx as unknown as Ctx2D, layerTransform, LW, lh);

    const cl = layer.cropLeft ?? 0, cr = layer.cropRight ?? 0;
    const ct = layer.cropTop ?? 0, cb = layer.cropBottom ?? 0;
    if (cl > 0 || cr > 0 || ct > 0 || cb > 0) {
      wCtx.beginPath();
      wCtx.rect(cl * LW, ct * lh, (1 - cl - cr) * LW, (1 - ct - cb) * lh);
      wCtx.clip();
    }

    if (layer.layerType === 'image') {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        const intensity = layer.pulseIntensity ?? 0.3;
        const pulseScale = (layer.pulse && data)
          ? 1 + data.energy * intensity * 0.3 * (data.isBeat ? 1.5 : 1.0)
          : 1;
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, LW, lh, layer.fit);
        if (pulseScale !== 1) {
          wCtx.translate(LW / 2, lh / 2);
          wCtx.scale(pulseScale, pulseScale);
          wCtx.translate(-LW / 2, -lh / 2);
        }
        wCtx.drawImage(bmp, dx, dy, dw, dh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(wCtx as unknown as Ctx2D, layer, LW, lh, data);
    } else {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      EFFECTS[layer.effect as EffectName]?.draw(wCtx as unknown as Ctx2D, data, LW, lh, palette);
    }

    wCtx.restore();
  }

  // 2. Blit working canvas onto output canvas with global transform applied.
  ctx.save();
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, LW, lh);
  applyTransform(ctx as unknown as Ctx2D, globalTransform, LW, lh);
  ctx.drawImage(workingCanvas, 0, 0);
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
      if (ctx) ctx.imageSmoothingQuality = 'high';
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

      // Load images and fonts before signalling ready so frames render correctly
      await Promise.all([
        syncImageBitmaps(msg.layers),
        syncFonts(msg.layers),
      ]);
      self.postMessage({ type: 'ready' });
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
