import { parentPort } from 'worker_threads';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Canvas, SKRSContext2D, Image } from '@napi-rs/canvas';
import { renderFrame, WATERMARK_SVG } from './renderer.js';
import { preloadFonts } from './fonts.js';
import type { Layer, Transform } from './types.js';
import type { AudioData } from './analyzer.js';

type InitMsg = {
  type: 'init';
  ssWidth: number;
  ssHeight: number;
  fps: number;
  layers: Layer[];
  transform: Transform;
  backgroundColor: string;
  removeWatermark: boolean;
};

type ChunkMsg = {
  type: 'renderChunk';
  warmupFrames: AudioData[];
  frames: AudioData[];
  startIndex: number;
};

let canvas: Canvas;
let ctx: SKRSContext2D;
// Working canvas: accumulates trail and composites layers at logical resolution (1920×lh).
// The output canvas (ctx) is cleared each frame and receives the global-transformed blit.
let workingCanvas: Canvas;
let workingCtx: SKRSContext2D;
let cfg: Omit<InitMsg, 'type'>;
const images = new Map<string, Image>();
let watermarkImage: Image | null = null;

parentPort!.on('message', async (msg: InitMsg | ChunkMsg) => {
  if (msg.type === 'init') {
    cfg = msg;
    canvas = createCanvas(msg.ssWidth, msg.ssHeight);
    ctx = canvas.getContext('2d');
    (ctx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';

    // Working canvas at logical resolution (1920 × lh)
    const lw = 1920;
    const lh = Math.round(msg.ssHeight / (msg.ssWidth / lw));
    workingCanvas = createCanvas(lw, lh);
    workingCtx = workingCanvas.getContext('2d');
    (workingCtx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';

    await preloadFonts(msg.layers);
    for (const layer of msg.layers) {
      if (layer.layerType === 'image' && layer.imageDataUrl) {
        try { images.set(layer.id, await loadImage(layer.imageDataUrl)); }
        catch { /* skip unloadable images */ }
      }
    }

    if (!msg.removeWatermark) {
      try { watermarkImage = await loadImage(Buffer.from(WATERMARK_SVG)); }
      catch { watermarkImage = null; }
    } else {
      watermarkImage = null;
    }

    parentPort!.postMessage({ type: 'ready' });
    return;
  }

  // type === 'renderChunk'
  const { ssWidth, ssHeight, fps, layers, transform, backgroundColor } = cfg;

  // Warm-up frames: render but discard to build canvas trail state
  for (const frameData of msg.warmupFrames) {
    renderFrame(frameData, ssWidth, ssHeight, fps, layers, transform, backgroundColor, 0, ctx, images, workingCtx, workingCanvas, watermarkImage);
  }

  // Real frames: render and stream back to main thread
  for (let i = 0; i < msg.frames.length; i++) {
    renderFrame(msg.frames[i], ssWidth, ssHeight, fps, layers, transform, backgroundColor, 0, ctx, images, workingCtx, workingCanvas, watermarkImage);
    const raw = canvas.data();
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    parentPort!.postMessage(
      { type: 'frame', frameIndex: msg.startIndex + i, buffer: buf },
      [buf],
    );
  }
});
