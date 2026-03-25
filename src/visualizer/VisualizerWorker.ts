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
import { getFontDef, parseWoff2Url } from './fonts.js';
import { NeonGridEffect } from './effects/NeonGridEffect.js';
import { HypnoVortex } from './effects/HypnoVortex.js';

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
  neongrid: new NeonGridEffect(),
  hypnovortex: new HypnoVortex(),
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
const loadedFonts = new Set<string>();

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
        // WorkerGlobalScope.fonts is available in modern browsers
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      }
      loadedFonts.add(family);
    } catch {
      loadedFonts.add(family); // mark as attempted, use fallback
    }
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

function drawText(
  c: OffscreenCanvasRenderingContext2D,
  layer: Layer,
  w: number,
  h: number,
  audioData: AudioData | null,
): void {
  const text = layer.text ?? '';
  if (!text) return;
  const fontSize = Math.round((layer.fontSize ?? 64) * (h / 1080));
  const fontFamily = layer.fontFamily ?? 'Arial';
  const fontParts: string[] = [];
  if (layer.fontStyle === 'italic') fontParts.push('italic');
  if (layer.fontWeight === 'bold') fontParts.push('bold');
  fontParts.push(`${fontSize}px`, `"${fontFamily}"`);

  const lines = text.split('\n');
  const lineHeight = fontSize * 1.25;
  const textAlign = layer.textAlign ?? 'center';

  const x = w / 2;
  const y = h / 2;

  const pulseScale = (layer.pulse && audioData)
    ? 1 + audioData.energy * (layer.pulseIntensity ?? 0.3) * 0.3 * (audioData.isBeat ? 1.5 : 1.0)
    : 1;
  if (pulseScale !== 1) {
    c.save();
    c.translate(x, y);
    c.scale(pulseScale, pulseScale);
    c.translate(-x, -y);
  }

  c.font = fontParts.join(' ');
  c.textAlign = textAlign as CanvasTextAlign;
  c.textBaseline = 'middle';

  const startY = y - ((lines.length - 1) * lineHeight) / 2;

  if (layer.textStrokeEnabled) {
    c.strokeStyle = toRgba(layer.textStrokeColor ?? '#000000', layer.textStrokeOpacity ?? 1);
    c.lineWidth = Math.max(1, (layer.textStrokeWidth ?? 3) * (h / 1080));
    c.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      c.strokeText(lines[i], x, startY + i * lineHeight);
    }
  }

  c.fillStyle = layer.textColor ?? '#ffffff';
  for (let i = 0; i < lines.length; i++) {
    c.fillText(lines[i], x, startY + i * lineHeight);
  }

  const textDecoration = layer.textDecoration ?? 'none';
  if (textDecoration !== 'none') {
    c.strokeStyle = layer.textColor ?? '#ffffff';
    c.lineWidth = Math.max(1, fontSize * 0.05);
    for (let i = 0; i < lines.length; i++) {
      const lineY = startY + i * lineHeight;
      const tw = c.measureText(lines[i]).width;
      let lx = x;
      if (textAlign === 'center') lx = x - tw / 2;
      else if (textAlign === 'right') lx = x - tw;
      const decorY = textDecoration === 'underline' ? lineY + fontSize * 0.55 : lineY;
      c.beginPath();
      c.moveTo(lx, decorY);
      c.lineTo(lx + tw, decorY);
      c.stroke();
    }
  }

  if (pulseScale !== 1) c.restore();
}

function renderFrame(): void {
  if (!ctx) return;
  const scale = width / 1920;
  const lw = 1920;
  const lh = Math.round(height / scale);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = toRgba(backgroundColor, bgAlpha);
  ctx.fillRect(0, 0, lw, lh);
  for (const layer of layers) {
    if (layer.visible === false) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
    ctx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
    const layerTransform = layer.transform ?? DEFAULT_TRANSFORM;
    applyTransform(ctx, layerTransform, lw, lh);
    applyTransform(ctx, globalTransform, lw, lh);

    if (layer.layerType === 'image') {
      const bmp = imageBitmapCache.get(layer.id);
      if (bmp) {
        const intensity = layer.pulseIntensity ?? 0.3;
        const pulseScale = (layer.pulse && latestAudioData)
          ? 1 + latestAudioData.energy * intensity * 0.3 * (latestAudioData.isBeat ? 1.5 : 1.0)
          : 1;
        const { dx, dy, dw, dh } = computeDrawRect(bmp.width, bmp.height, lw, lh, layer.fit);
        if (pulseScale !== 1) {
          ctx.translate(lw / 2, lh / 2);
          ctx.scale(pulseScale, pulseScale);
          ctx.translate(-lw / 2, -lh / 2);
        }
        ctx.drawImage(bmp, dx, dy, dw, dh);
      }
    } else if (layer.layerType === 'text' || layer.text !== undefined) {
      drawText(ctx, layer, lw, lh, latestAudioData);
    } else if (latestAudioData) {
      const palette = layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0
        ? layer.customPalette
        : getPalette(layer.palette ?? 'neon');
      EFFECTS[layer.effect as EffectName]?.draw(ctx, latestAudioData, lw, lh, palette);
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
      syncFonts(msg.layers).catch(() => {});
      startLoop();
      break;
    case 'audioData':
      latestAudioData = msg.data;
      break;
    case 'setLayers': {
      layers = msg.layers;
      syncImageBitmaps(msg.layers).catch(() => {});
      syncFonts(msg.layers).catch(() => {});
      break;
    }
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
