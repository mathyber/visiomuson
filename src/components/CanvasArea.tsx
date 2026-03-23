import { useRef, useEffect, useState, type RefObject } from 'react';
import { useT } from '../i18n/index.js';

export const ASPECT_RATIOS = ['16:9', '4:3', '1:1', '21:9', '9:16'] as const;
export type AspectRatio = string;

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  isDragOver: boolean;
  aspectRatio: AspectRatio;
}

export function parseRatio(ar: string): [number, number] | null {
  const parts = ar.split(':').map(Number);
  if (parts.length !== 2 || parts.some(n => !isFinite(n) || n <= 0)) return null;
  return [parts[0], parts[1]];
}

export default function CanvasArea({ canvasRef, isDragOver, aspectRatio }: Props) {
  const { t } = useT();
  const outerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const PAD = 32;
    const parsed = parseRatio(aspectRatio);
    const targetRatio = parsed ? parsed[0] / parsed[1] : 16 / 9;

    const compute = () => {
      const { width, height } = outer.getBoundingClientRect();
      const availW = Math.max(1, width - PAD);
      const availH = Math.max(1, height - PAD);
      const containerRatio = availW / availH;

      let w: number, h: number;
      if (containerRatio > targetRatio) {
        h = availH;
        w = h * targetRatio;
      } else {
        w = availW;
        h = w / targetRatio;
      }
      setSize({ width: Math.floor(w), height: Math.floor(h) });
    };

    const ro = new ResizeObserver(compute);
    ro.observe(outer);
    compute();
    return () => ro.disconnect();
  }, [aspectRatio]);

  return (
    <div id="canvas-area" ref={outerRef}>
      <div
        id="canvas-wrapper"
        style={size.width > 0 ? { width: size.width, height: size.height } : undefined}
      >
        <canvas id="visualizer-canvas" ref={canvasRef} />
        {isDragOver && (
          <div id="drop-overlay">
            <div id="drop-overlay-icon">🎵</div>
            <div id="drop-overlay-text">{t('dropAudioHere')}</div>
          </div>
        )}
      </div>
    </div>
  );
}
