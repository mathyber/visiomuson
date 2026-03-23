import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import { getPalette } from './palettes.js';
import type { BaseEffect } from './BaseEffect.js';
import type { EffectName, EffectTransform } from './VisualizerEngine.js';
import type { PaletteName } from './palettes.js';
import type { AudioData } from '../audio/types.js';

// Display canvas runs at ~60fps with trail alpha=0.85 (keeps 15% of previous frame).
// At a different recording fps, we correct the alpha so trails fade at the same
// per-second rate: alpha = 1 - (1 - 0.85)^(DISPLAY_FPS / recordFps)
const DISPLAY_FPS = 60;
const DISPLAY_TRAIL_KEEP = 1 - 0.85; // = 0.15

function trailAlpha(fps: number): number {
  return 1 - Math.pow(DISPLAY_TRAIL_KEEP, DISPLAY_FPS / fps);
}

const EFFECTS: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
};

let ctx: OffscreenCanvasRenderingContext2D | null = null;
let width = 0;
let height = 0;
let frameMs = 1000 / 30;
let bgAlpha = trailAlpha(30);
let currentEffect: EffectName = 'spectrum';
let currentPalette: string[] = getPalette('neon');
let transform: EffectTransform = {
  rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1,
};
let latestAudioData: AudioData | null = null;
let timerId: ReturnType<typeof setTimeout> | null = null;

function applyTransform(c: OffscreenCanvasRenderingContext2D, w: number, h: number): void {
  const { rotation, mirrorX, mirrorY, offsetX, offsetY, scale } = transform;
  const ox = (offsetX / 100) * (w / 2);
  const oy = (offsetY / 100) * (h / 2);
  c.translate(w / 2 + ox, h / 2 + oy);
  c.rotate((rotation * Math.PI) / 180);
  c.scale(mirrorX ? -scale : scale, mirrorY ? -scale : scale);
  c.translate(-w / 2, -h / 2);
}

function renderFrame(): void {
  if (!ctx) return;
  ctx.save();
  ctx.fillStyle = `rgba(10, 10, 15, ${bgAlpha})`;
  ctx.fillRect(0, 0, width, height);
  if (latestAudioData) {
    ctx.save();
    applyTransform(ctx, width, height);
    EFFECTS[currentEffect].draw(ctx, latestAudioData, width, height, currentPalette);
    ctx.restore();
  }
  ctx.restore();
}

function startLoop(): void {
  function loop() {
    renderFrame();
    timerId = setTimeout(loop, frameMs) as unknown as ReturnType<typeof setTimeout>;
  }
  loop();
}

type WorkerMsg =
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; fps: number; effect: EffectName; palette: PaletteName; colors?: string[]; transform: EffectTransform }
  | { type: 'audioData'; data: AudioData }
  | { type: 'setEffect'; effect: EffectName }
  | { type: 'setPalette'; palette: PaletteName; colors?: string[] }
  | { type: 'setTransform'; transform: EffectTransform }
  | { type: 'stop' };

self.onmessage = (e: MessageEvent<WorkerMsg>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init':
      width = msg.width;
      height = msg.height;
      frameMs = 1000 / msg.fps;
      bgAlpha = trailAlpha(msg.fps);
      ctx = msg.canvas.getContext('2d');
      currentEffect = msg.effect;
      currentPalette = msg.colors ? [...msg.colors] : getPalette(msg.palette);
      transform = msg.transform;
      startLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      break;
    case 'setEffect':
      currentEffect = msg.effect;
      break;
    case 'setPalette':
      currentPalette = msg.colors ? [...msg.colors] : getPalette(msg.palette);
      break;
    case 'setTransform':
      transform = msg.transform;
      break;
    case 'stop':
      if (timerId !== null) { clearTimeout(timerId); timerId = null; }
      ctx = null;
      break;
  }
};
