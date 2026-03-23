import type { RefObject } from 'react';
import { useT } from '../i18n/index.js';

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  isDragOver: boolean;
}

export default function CanvasArea({ canvasRef, isDragOver }: Props) {
  const { t } = useT();

  return (
    <div id="canvas-wrapper">
      <canvas id="visualizer-canvas" ref={canvasRef} />
      {isDragOver && (
        <div id="drop-overlay">
          <div id="drop-overlay-icon">🎵</div>
          <div id="drop-overlay-text">{t('dropAudioHere')}</div>
        </div>
      )}
    </div>
  );
}
