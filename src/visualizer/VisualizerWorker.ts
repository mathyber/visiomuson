import { SpectrumBars } from './effects/SpectrumBars.js';
import { Waveform } from './effects/Waveform.js';
import { CircularSpectrum } from './effects/CircularSpectrum.js';
import { getPalette } from './palettes.js';
import type { BaseEffect } from './BaseEffect.js';
import type { EffectName } from './VisualizerEngine.js';
import type { EffectTransform } from './transform.js';
import { DEFAULT_TRANSFORM } from './transform.js';
import type { AudioData } from '../audio/types.js';
import type { Layer } from '../api/client.js';

// Display canvas runs at ~60fps with trail alpha=0.85 (keeps 15% of previous frame).
// At a different recording fps, we correct the alpha so trails fade at the same
// per-second rate: alpha = 1 - (1 - 0.85)^(DISPLAY_FPS / recordFps)
const DISPLAY_FPS = 60;
const DISPLAY_TRAIL_KEEP = 1 - 0.85; // = 0.15

function trailAlpha(fps: number): number {
  return 1 - Math.pow(DISPLAY_TRAIL_KEEP, DISPLAY_FPS / fps);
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
let layers: Layer[] = [];
let globalTransform: EffectTransform = { ...DEFAULT_TRANSFORM };
let backgroundColor = '#0a0a0f';
let latestAudioData: AudioData | null = null;
let timerId: ReturnType<typeof setTimeout> | null = null;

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

function renderFrame(): void {
  if (!ctx) return;
  ctx.save();
  ctx.fillStyle = toRgba(backgroundColor, bgAlpha);
  ctx.fillRect(0, 0, width, height);
  if (latestAudioData) {
    for (const layer of layers) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette);
      applyTransform(ctx, layerTransform, width, height);
      applyTransform(ctx, globalTransform, width, height);
      EFFECTS[layer.effect as EffectName]?.draw(ctx, latestAudioData, width, height, palette);
      ctx.restore();
    }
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
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; fps: number; layers: Layer[]; transform: EffectTransform; backgroundColor: string }
  | { type: 'audioData'; data: AudioData }
  | { type: 'setLayers'; layers: Layer[] }
  | { type: 'setTransform'; transform: EffectTransform }
  | { type: 'setBackground'; backgroundColor: string }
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
      layers = msg.layers;
      globalTransform = msg.transform;
      backgroundColor = msg.backgroundColor;
      startLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      break;
    case 'setLayers':
      layers = msg.layers;
      break;
    case 'setTransform':
      globalTransform = msg.transform;
      break;
    case 'setBackground':
      backgroundColor = msg.backgroundColor;
      break;
    case 'stop':
      if (timerId !== null) { clearTimeout(timerId); timerId = null; }
      ctx = null;
      break;
  }
};
