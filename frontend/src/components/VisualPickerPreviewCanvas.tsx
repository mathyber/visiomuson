import { useEffect, useRef, useState } from 'react';
import type { AudioData } from '@shared/audioData.js';
import type { Ctx2D } from '@shared/canvas.js';
import { scaleAudioData } from '@shared/renderUtils.js';
import type { PreviewAudioBias } from '../visualizer/previewFakeAudio.js';
import {
  VISUAL_PREVIEW_H,
  VISUAL_PREVIEW_SENSITIVITY,
  VISUAL_PREVIEW_STATIC_T,
  VISUAL_PREVIEW_W,
  makeVisualPreviewAudioData,
} from '../visualizer/previewFakeAudio.js';

export type PreviewRenderer = {
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: Record<string, unknown>): void;
};

interface Props<T extends string> {
  item: T;
  palette: string[];
  bias: PreviewAudioBias;
  createRenderer: (item: T) => PreviewRenderer;
  width: number;
  height: number;
  className?: string;
  animated?: boolean;
  sensitivity?: number;
  staticFrameCount?: number;
  staticFrameStepSec?: number;
  rendererParams?: Record<string, unknown>;
  transformAudioData?: (data: AudioData) => AudioData;
}

export default function VisualPickerPreviewCanvas<T extends string>({
  item,
  palette,
  bias,
  createRenderer,
  width,
  height,
  className,
  animated = false,
  sensitivity,
  staticFrameCount = 1,
  staticFrameStepSec = 1 / 30,
  rendererParams,
  transformAudioData,
}: Props<T>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PreviewRenderer | null>(null);
  const rafRef = useRef<number>(0);
  const startRef = useRef<number>(0);
  const [isVisible, setIsVisible] = useState(false);

  // Defer renderer construction/drawing until the card actually scrolls into view,
  // so opening the picker doesn't build+draw every effect at once (heavy on weak devices).
  useEffect(() => {
    if (isVisible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setIsVisible(true);
    }, { rootMargin: '200px' });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) return;
    rendererRef.current = createRenderer(item);
  }, [createRenderer, item, isVisible]);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;

    const drawFrame = (time: number) => {
      const canvas = canvasRef.current;
      const renderer = rendererRef.current;
      if (!canvas || !renderer) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (!previewCanvasRef.current) {
        const preview = document.createElement('canvas');
        preview.width = VISUAL_PREVIEW_W;
        preview.height = VISUAL_PREVIEW_H;
        previewCanvasRef.current = preview;
      }
      const previewCanvas = previewCanvasRef.current;
      const previewCtx = previewCanvas.getContext('2d');
      if (!previewCtx) return;

      const rawData = makeVisualPreviewAudioData(time, bias);
      const scaledData = sensitivity === 1
        ? rawData
        : scaleAudioData(rawData, sensitivity ?? VISUAL_PREVIEW_SENSITIVITY);
      const data = transformAudioData ? transformAudioData(scaledData) : scaledData;

      previewCtx.clearRect(0, 0, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H);
      renderer.draw(previewCtx as unknown as Ctx2D, data, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H, palette, rendererParams);
      ctx.clearRect(0, 0, width, height);
      // 'low' (the default) is much cheaper than 'high' when this runs for many cards at once.
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(previewCanvas, 0, 0, width, height);
    };

    // Spread frames across rAF ticks (one per tick) instead of a synchronous loop,
    // so drawing many cards at once doesn't block the main thread in a single task.
    const maxFrames = animated ? Infinity : Math.max(1, Math.min(90, Math.round(staticFrameCount)));
    const step = Math.max(1 / 240, Math.min(0.2, staticFrameStepSec));
    let frameIndex = 0;
    startRef.current = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      if (animated) {
        if (!startRef.current) startRef.current = now;
        drawFrame((now - startRef.current) / 1000);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      drawFrame(VISUAL_PREVIEW_STATIC_T + frameIndex * step);
      frameIndex += 1;
      if (frameIndex < maxFrames) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [animated, bias, height, palette, rendererParams, sensitivity, staticFrameCount, staticFrameStepSec, transformAudioData, width, isVisible]);

  return <canvas ref={canvasRef} width={width} height={height} className={className} />;
}
