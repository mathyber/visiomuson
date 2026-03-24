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

const imageBitmapCache = new Map<string, ImageBitmap>();

async function syncImageBitmaps(newLayers: Layer[]): Promise<void> {
  const activeIds = new Set(newLayers.map(l => l.id));
  // Clean up bitmaps for removed layers
  for (const [id, bmp] of imageBitmapCache) {
    if (!activeIds.has(id)) { bmp.close(); imageBitmapCache.delete(id); }
  }
  // Load bitmaps for new image layers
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

function computeDrawRect(
  imgW: number, imgH: number,
  canvasW: number, canvasH: number,
  fit: Layer['fit'],
): { dx: number; dy: number; dw: number; dh: number } {
  switch (fit) {
    case 'contain': {
      const s = Math.min(canvasW / imgW, canvasH / imgH);
      const dw = imgW * s, dh = imgH * s;
      return { dx: (canvasW - dw) / 2, dy: (canvasH - dh) / 2, dw, dh };
    }
    case 'cover': {
      const s = Math.max(canvasW / imgW, canvasH / imgH);
      const dw = imgW * s, dh = imgH * s;
      return { dx: (canvasW - dw) / 2, dy: (canvasH - dh) / 2, dw, dh };
    }
    case 'none':
      return { dx: (canvasW - imgW) / 2, dy: (canvasH - imgH) / 2, dw: imgW, dh: imgH };
    default: // 'fill'
      return { dx: 0, dy: 0, dw: canvasW, dh: canvasH };
  }
}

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
  for (const layer of layers) {
    if (layer.visible === false) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    applyTransform(ctx, layerTransform, width, height);
    applyTransform(ctx, globalTransform, width, height);

    if (layer.layerType === 'image') {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        const intensity = layer.pulseIntensity ?? 0.3;
        const pulseScale = (layer.pulse && latestAudioData)
          ? 1 + latestAudioData.energy * intensity * 0.3 * (latestAudioData.isBeat ? 1.5 : 1.0)
          : 1;
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, width, height, layer.fit);
        if (pulseScale !== 1) {
          ctx.translate(width / 2, height / 2);
          ctx.scale(pulseScale, pulseScale);
          ctx.translate(-width / 2, -height / 2);
        }
        ctx.drawImage(bmp, dx, dy, dw, dh);
      }
    } else if (latestAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      EFFECTS[layer.effect as EffectName]?.draw(ctx, latestAudioData, width, height, palette);
    }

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
      syncImageBitmaps(msg.layers).catch(() => {});
      startLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      break;
    case 'setLayers':
      layers = msg.layers;
      syncImageBitmaps(msg.layers).catch(() => {});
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
      for (const bmp of imageBitmapCache.values()) bmp.close();
      imageBitmapCache.clear();
      break;
  }
};
