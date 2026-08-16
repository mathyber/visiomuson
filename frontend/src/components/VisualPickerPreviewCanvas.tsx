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
  isLowEndDevice,
  makeVisualPreviewAudioData,
} from '../visualizer/previewFakeAudio.js';

export type PreviewRenderer = {
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: Record<string, unknown>): void;
  /** Optional — see BaseEffect.warmUp. Effects that compile asynchronously (AiCustomEffect) need
   * this awaited before their first draw() can produce anything; effects without it are ready
   * immediately, same as everywhere else this hook is optional. */
  warmUp?(params?: Record<string, unknown>): Promise<void> | void;
  /** Optional — see BaseEffect.dispose. Called when this renderer is about to be replaced or the
   * component unmounts, so a WASM-backed effect (AiCustomEffect again) doesn't leak its runtime
   * every time `item`/`createRenderer` changes — which, for a layer's live thumbnail, can happen
   * on every unrelated edit to that layer since `createRenderer` is a fresh closure each render. */
  dispose?(): void;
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
  /** Delay before this card's very first draw, so many cards becoming visible at once (e.g. on modal open) don't all draw in the same frame. */
  initialDelayMs?: number;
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
  initialDelayMs = 0,
}: Props<T>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PreviewRenderer | null>(null);
  const rafRef = useRef<number>(0);
  const startRef = useRef<number>(0);
  const isIntersectingRef = useRef(false);
  const hasDrawnOnceRef = useRef(false);
  const [isVisible, setIsVisible] = useState(false);
  const [ready, setReady] = useState(false);

  // Defer renderer construction/drawing until the card actually scrolls into view (once),
  // and keep tracking intersection afterwards so an active hover animation can pause off-screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      isIntersectingRef.current = entry.isIntersecting;
      if (entry.isIntersecting) setIsVisible(true);
    }, { rootMargin: '200px' });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    const renderer = createRenderer(item);
    rendererRef.current = renderer;
    setReady(false);
    if (renderer.warmUp) {
      void Promise.resolve(renderer.warmUp(rendererParams))
        .catch(() => {})
        .finally(() => { if (!cancelled) setReady(true); });
    } else {
      setReady(true);
    }
    return () => {
      cancelled = true;
      renderer.dispose?.();
    };
  }, [createRenderer, item, isVisible]);

  useEffect(() => {
    if (!isVisible || !ready) return;
    let cancelled = false;
    let delayTimeoutId: number | undefined;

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
    let frameParity = 0;
    startRef.current = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      if (animated) {
        if (!startRef.current) startRef.current = now;
        // Skip drawing (but keep the loop alive) once the card scrolls out of view,
        // and halve the effective frame rate on weak devices.
        frameParity += 1;
        if (isIntersectingRef.current && (!isLowEndDevice || frameParity % 2 === 0)) {
          drawFrame((now - startRef.current) / 1000);
        }
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      drawFrame(VISUAL_PREVIEW_STATIC_T + frameIndex * step);
      frameIndex += 1;
      if (frameIndex < maxFrames) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    // Only the very first draw (typically many cards becoming visible together on modal open)
    // gets staggered; subsequent re-runs (e.g. hover starting/stopping) start immediately.
    const delay = hasDrawnOnceRef.current ? 0 : Math.max(0, initialDelayMs);
    hasDrawnOnceRef.current = true;
    if (delay > 0) {
      delayTimeoutId = window.setTimeout(() => {
        if (!cancelled) rafRef.current = requestAnimationFrame(tick);
      }, delay);
    } else {
      rafRef.current = requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (delayTimeoutId !== undefined) window.clearTimeout(delayTimeoutId);
      cancelAnimationFrame(rafRef.current);
    };
  }, [animated, bias, height, palette, rendererParams, sensitivity, staticFrameCount, staticFrameStepSec, transformAudioData, width, isVisible, ready, initialDelayMs]);

  return <canvas ref={canvasRef} width={width} height={height} className={className} />;
}
