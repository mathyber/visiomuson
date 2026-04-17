import { parentPort } from 'worker_threads';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Canvas, SKRSContext2D, Image } from '@napi-rs/canvas';
import { renderFrame } from './renderer.js';
import { preloadFonts } from './fonts.js';
import type { Layer, Transform } from './types.js';
import type { AudioData } from './analyzer.js';
import { effectInstances, type EffectName } from '@shared/effects/registry.js';
import type { EffectState } from '@shared/effects/BaseEffect.js';

type InitMsg = {
  type: 'init';
  ssWidth: number;
  ssHeight: number;
  fps: number;
  sensitivity: number;
  smoothing: number;
  layers: Layer[];
  transform: Transform;
  backgroundColor: string;
  removeWatermark: boolean;
  timelineMode?: boolean;
};

type ClearCanvasMsg = { type: 'clearCanvas' };

type ChunkMsg = {
  type: 'renderChunk';
  warmupFrames: AudioData[];
  frames: AudioData[];
  startIndex: number;
  /** Effect states captured at this chunk's start frame — applied after warmup. */
  initialEffectStates?: Record<string, EffectState>;
  /**
   * Effect states at the start of the warmup window (may precede the chunk start).
   * Applied BEFORE warmup so the warmup follows the same particle trajectory as the
   * pre-simulation, producing canvas glow at the correct positions.
   */
  warmupStartEffectStates?: Record<string, EffectState>;
};

let canvas: Canvas;
let ctx: SKRSContext2D;
// Working canvas: accumulates trail and composites layers at logical resolution (1920×lh).
// The output canvas (ctx) is cleared each frame and receives the global-transformed blit.
let workingCanvas: Canvas;
let workingCtx: SKRSContext2D;
let cfg: Omit<InitMsg, 'type'>;
const images = new Map<string, Image>();

function waitForToken(frameIndex: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const onMsg = (m: { type: string }) => {
      if (m.type === 'tokenGranted') {
        parentPort!.off('message', onMsg);
        resolve();
      }
    };
    parentPort!.on('message', onMsg);
    parentPort!.postMessage({ type: 'requestToken', frameIndex });
  });
}

parentPort!.on('message', async (msg: InitMsg | ChunkMsg | ClearCanvasMsg | { type: 'tokenGranted' }) => {
  // tokenGranted is handled inline inside waitForToken — ignore here
  if (msg.type === 'tokenGranted') return;

  if (msg.type === 'clearCanvas') {
    // Recreate canvases to flush accumulated trail state between segments
    const lw = 1920;
    const lh = Math.round(cfg.ssHeight / (cfg.ssWidth / lw));
    canvas = createCanvas(cfg.ssWidth, cfg.ssHeight);
    ctx = canvas.getContext('2d');
    (ctx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
    workingCanvas = createCanvas(lw, lh);
    workingCtx = workingCanvas.getContext('2d');
    (workingCtx as unknown as { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
    parentPort!.postMessage({ type: 'canvasCleared' });
    return;
  }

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

    parentPort!.postMessage({ type: 'ready' });
    return;
  }

  // type === 'renderChunk'
  const { ssWidth, ssHeight, fps, sensitivity, smoothing, layers, transform, backgroundColor } = cfg;

  // Apply initial effect states before warmup so the canvas trail is built
  // using the correct effect appearance (fire at correct density, smoke at correct positions).
  const applyEffectStates = (states: Record<string, EffectState> | undefined): void => {
    if (!states) return;
    for (const [name, state] of Object.entries(states)) {
      effectInstances[name as EffectName]?.setState(state);
    }
  };

  // Apply warmup-origin state before warmup. This is the pre-simulation's state at the
  // beginning of the warmup window, so the warmup follows the exact same particle
  // trajectory — and builds canvas glow at the same positions — as the pre-sim did.
  applyEffectStates(msg.warmupStartEffectStates ?? msg.initialEffectStates);

  // Warm-up frames: render but discard to build canvas trail state
  for (let j = 0; j < msg.warmupFrames.length; j++) {
    const warmupFrameIndex = msg.startIndex - msg.warmupFrames.length + j;
    renderFrame(msg.warmupFrames[j], sensitivity, smoothing, ssWidth, ssHeight, fps, layers, transform, backgroundColor, 0, ctx, images, workingCtx, workingCanvas, !cfg.removeWatermark, cfg.timelineMode, warmupFrameIndex / fps);
  }

  // After warmup the effect instances should naturally be at the chunk-start state
  // (warmup replayed the exact pre-sim trajectory). Restore as a safety net in case
  // of any floating-point drift between the sim and render paths.
  applyEffectStates(msg.initialEffectStates);

  // Real frames: acquire backpressure token, render, then stream back to main thread.
  // The token ensures the main thread's reorderBuffer never grows beyond MAX_INFLIGHT_FRAMES.
  for (let i = 0; i < msg.frames.length; i++) {
    await waitForToken(msg.startIndex + i);
    renderFrame(msg.frames[i], sensitivity, smoothing, ssWidth, ssHeight, fps, layers, transform, backgroundColor, 0, ctx, images, workingCtx, workingCanvas, !cfg.removeWatermark, cfg.timelineMode, (msg.startIndex + i) / fps);
    const raw = canvas.data();
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    parentPort!.postMessage(
      { type: 'frame', frameIndex: msg.startIndex + i, buffer: buf },
      [buf],
    );
  }
});
