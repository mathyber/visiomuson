import { useRef, useEffect, useState, type RefObject } from 'react';
import { useT } from '../i18n/index.js';
import type { Layer } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import LayerOverlay from './LayerOverlay.js';
import { Music } from 'lucide-react';

export const ASPECT_RATIOS = ['16:9', '4:3', '1:1', '21:9', '9:16'] as const;
export type AspectRatio = string;

// Width values are standard 16:9 horizontal resolutions (label reflects vertical "p" name)
export const PREVIEW_WIDTHS = [640, 854, 1280, 1920, 3840] as const;
export type PreviewWidth = typeof PREVIEW_WIDTHS[number];
export const PREVIEW_LABELS: Record<PreviewWidth, string> = {
  640: '360p',
  854: '480p',
  1280: '720p',
  1920: '1080p',
  3840: '4K',
};

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  isDragOver: boolean;
  aspectRatio: AspectRatio;
  cropToDefaultRatio?: boolean;
  globalTransform?: EffectTransform;
  activeLayer?: Layer | null;
  /** All layers — used for smart snap guides to other layers / text boxes. */
  layers?: Layer[];
  /** Playback time (sec) for layer spin overlay sync; optional. */
  getPlaybackTimeSec?: () => number;
  onActiveLayerTransformChange?: (patch: Partial<EffectTransform>) => void;
  onActiveLayerChange?: (patch: Partial<Layer>) => void;
}

export function parseRatio(ar: string): [number, number] | null {
  const parts = ar.split(':').map(Number);
  if (parts.length !== 2 || parts.some(n => !isFinite(n) || n <= 0)) return null;
  return [parts[0], parts[1]];
}

export default function CanvasArea({ canvasRef, isDragOver, aspectRatio, cropToDefaultRatio, globalTransform, activeLayer, layers = [], getPlaybackTimeSec, onActiveLayerTransformChange, onActiveLayerChange }: Props) {
  const { t } = useT();
  const outerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const parsed = parseRatio(aspectRatio);
    const targetRatio = parsed ? parsed[0] / parsed[1] : 16 / 9;

    const compute = () => {
      const fs = document.fullscreenElement;
      const isFullscreen = Boolean(
        fs && (fs === outer || outer.contains(fs) || fs.contains(outer)),
      );
      const pad = isFullscreen ? 0 : 32;
      const { width, height } = outer.getBoundingClientRect();
      const availW = Math.max(1, width - pad);
      const availH = Math.max(1, height - pad);
      const containerRatio = availW / availH;

      let w: number, h: number;
      if (containerRatio > targetRatio) {
        h = availH;
        w = h * targetRatio;
      } else {
        w = availW;
        h = w / targetRatio;
      }
      const widthPx = Math.max(1, Math.min(Math.round(w), Math.floor(availW)));
      const heightPx = Math.max(1, Math.min(Math.round(h), Math.floor(availH)));
      setSize({ width: widthPx, height: heightPx });
    };

    const ro = new ResizeObserver(compute);
    ro.observe(outer);
    document.addEventListener('fullscreenchange', compute);
    compute();
    return () => {
      ro.disconnect();
      document.removeEventListener('fullscreenchange', compute);
    };
  }, [aspectRatio]);

  return (
    <div id="canvas-area" ref={outerRef}>
      <div
        id="canvas-wrapper"
        style={size.width > 0 ? { width: size.width, height: size.height } : undefined}
      >
        <canvas id="visualizer-canvas" ref={canvasRef} />
        {activeLayer && onActiveLayerTransformChange && onActiveLayerChange && (
          <LayerOverlay
            layer={activeLayer}
            allLayers={layers}
            canvasSize={size}
            aspectRatio={aspectRatio}
            cropToDefaultRatio={cropToDefaultRatio}
            globalTransform={globalTransform ?? DEFAULT_TRANSFORM}
            getPlaybackTimeSec={getPlaybackTimeSec}
            onTransformChange={onActiveLayerTransformChange}
            onLayerChange={onActiveLayerChange}
          />
        )}
        {isDragOver && (
          <div id="drop-overlay">
            <div id="drop-overlay-icon"><Music size={100}/></div>
            <div id="drop-overlay-text">{t('dropAudioHere')}</div>
          </div>
        )}
      </div>
    </div>
  );
}
