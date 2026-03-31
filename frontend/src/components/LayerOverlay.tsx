import { useCallback, useState } from 'react';
import type { Layer } from '../api/client.js';
import type { EffectTransform } from '../visualizer/transform.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { parseRatio } from './CanvasArea.js';

interface Props {
  layer: Layer;
  canvasSize: { width: number; height: number };
  aspectRatio: string;
  globalTransform: EffectTransform;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  onLayerChange: (patch: Partial<Layer>) => void;
}

export default function LayerOverlay({ layer, canvasSize, aspectRatio, globalTransform, onTransformChange, onLayerChange }: Props) {
  const t = layer.transform ?? DEFAULT_TRANSFORM;
  const gt = globalTransform;
  const [rW, rH] = parseRatio(aspectRatio) ?? [16, 9];

  const LW = 1920;
  const lh = Math.round(LW * rH / rW);
  const scaleF = canvasSize.width / LW;

  const ox = (t.offsetX / 100) * (LW / 2);
  const oy = (t.offsetY / 100) * (lh / 2);
  const sx = Math.abs(t.scale * t.scaleX);
  const sy = Math.abs(t.scale * t.scaleY);

  const cx = (LW / 2 + ox) * scaleF;
  const cy = (lh / 2 + oy) * scaleF;
  const elW = sx * canvasSize.width;
  const elH = sy * canvasSize.height;
  const boxLeft = cx - elW / 2;
  const boxTop = cy - elH / 2;

  const cl = layer.cropLeft ?? 0;
  const cr = layer.cropRight ?? 0;
  const ct = layer.cropTop ?? 0;
  const cb = layer.cropBottom ?? 0;
  const hasCrop = cl > 0 || cr > 0 || ct > 0 || cb > 0;
  const cropL = cl * elW;
  const cropT = ct * elH;
  const cropW = (1 - cl - cr) * elW;
  const cropH = (1 - ct - cb) * elH;
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);

  const handleMoveMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startOffX = t.offsetX;
    const startOffY = t.offsetY;
    const w = canvasSize.width;
    const h = canvasSize.height;
    const SNAP_PX = 8;
    const canvasCx = w / 2;
    const canvasCy = h / 2;

    const onMove = (ev: MouseEvent) => {
      let nextOffX = startOffX + ((ev.clientX - startX) * 200) / w;
      let nextOffY = startOffY + ((ev.clientY - startY) * 200) / h;

      const nextOx = (nextOffX / 100) * (LW / 2);
      const nextOy = (nextOffY / 100) * (lh / 2);
      const nextCx = (LW / 2 + nextOx) * scaleF;
      const nextCy = (lh / 2 + nextOy) * scaleF;
      const nextBoxLeft = nextCx - elW / 2;
      const nextBoxTop = nextCy - elH / 2;
      const cropCenterX = nextBoxLeft + cropL + cropW / 2;
      const cropCenterY = nextBoxTop + cropT + cropH / 2;

      const deltaX = canvasCx - cropCenterX;
      const deltaY = canvasCy - cropCenterY;
      const doSnapX = Math.abs(deltaX) <= SNAP_PX;
      const doSnapY = Math.abs(deltaY) <= SNAP_PX;
      if (doSnapX) nextOffX += (deltaX * 200) / w;
      if (doSnapY) nextOffY += (deltaY * 200) / h;
      setSnapX(doSnapX);
      setSnapY(doSnapY);

      onTransformChange({ offsetX: nextOffX, offsetY: nextOffY });
    };
    const onUp = () => {
      setSnapX(false);
      setSnapY(false);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [t.offsetX, t.offsetY, canvasSize.width, canvasSize.height, onTransformChange]);

  const handleCropMouseDown = useCallback((e: React.MouseEvent, side: 'left' | 'right' | 'top' | 'bottom') => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startCl = cl, startCr = cr, startCt = ct, startCb = cb;
    const w = elW, h = elH;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (side === 'left') {
        onLayerChange({ cropLeft: Math.max(0, Math.min(1 - startCr - 0.01, startCl + dx / w)) });
      } else if (side === 'right') {
        onLayerChange({ cropRight: Math.max(0, Math.min(1 - startCl - 0.01, startCr - dx / w)) });
      } else if (side === 'top') {
        onLayerChange({ cropTop: Math.max(0, Math.min(1 - startCb - 0.01, startCt + dy / h)) });
      } else {
        onLayerChange({ cropBottom: Math.max(0, Math.min(1 - startCt - 0.01, startCb - dy / h)) });
      }
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [cl, cr, ct, cb, elW, elH, onLayerChange]);

  const handleCropReset = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onLayerChange({ cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 });
  }, [onLayerChange]);

  if (canvasSize.width === 0 || canvasSize.height === 0) return null;

  // CSS transform that mirrors the canvas global transform (applyTransform logic).
  // transform-origin: 50% 50% (canvas center) — same as the canvas pivot point.
  const gtox = (gt.offsetX / 100) * (canvasSize.width / 2);
  const gtoy = (gt.offsetY / 100) * (canvasSize.height / 2);
  const gtsx = gt.scale * gt.scaleX * (gt.mirrorX ? -1 : 1);
  const gtsy = gt.scale * gt.scaleY * (gt.mirrorY ? -1 : 1);
  const globalCssTransform = `translate(${gtox}px, ${gtoy}px) rotate(${gt.rotation}deg) scaleX(${gtsx}) scaleY(${gtsy})`;

  const HANDLE_LONG = 28;
  const HANDLE_SHORT = 8;
  const HANDLE_OFFSET = 4;

  const handleStyle = (cursor: string): React.CSSProperties => ({
    position: 'absolute',
    background: 'white',
    borderRadius: 3,
    cursor,
    pointerEvents: 'auto',
    boxShadow: '0 1px 4px rgba(0,0,0,0.6)',
    zIndex: 1,
  });

  return (
    <div className="overlay-root">
      {snapX && <div className="overlay-snap-line overlay-snap-line--v" />}
      {snapY && <div className="overlay-snap-line overlay-snap-line--h" />}
      {/* Mirror the canvas global transform so the overlay tracks the transformed content */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '50% 50%',
          transform: globalCssTransform,
          pointerEvents: 'none',
        }}
      >
      <div
        style={{
          position: 'absolute',
          left: boxLeft,
          top: boxTop,
          width: elW,
          height: elH,
          transform: `rotate(${t.rotation}deg)`,
          transformOrigin: 'center center',
          boxSizing: 'border-box',
          pointerEvents: 'auto',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Dashed outline for full layer extent (only shown when crop is active) */}
        {hasCrop && (
          <div className="overlay-crop-outline" />
        )}

        {/* Dark overlays for cropped regions */}
        {hasCrop && <>
          {cl > 0 && <div className="overlay-crop-shadow" style={{ left: 0, top: 0, width: cropL, height: elH }} />}
          {cr > 0 && <div className="overlay-crop-shadow" style={{ left: cropL + cropW, top: 0, width: cr * elW, height: elH }} />}
          {ct > 0 && <div className="overlay-crop-shadow" style={{ left: cropL, top: 0, width: cropW, height: cropT }} />}
          {cb > 0 && <div className="overlay-crop-shadow" style={{ left: cropL, top: cropT + cropH, width: cropW, height: cb * elH }} />}
        </>}

        {/* Solid crop-region border + drag-to-move zone */}
        <div
          style={{
            position: 'absolute',
            left: cropL,
            top: cropT,
            width: cropW,
            height: cropH,
            border: '2px solid rgba(255,255,255,0.85)',
            boxSizing: 'border-box',
            cursor: 'move',
            pointerEvents: 'auto',
          }}
          onMouseDown={handleMoveMouseDown}
          onDoubleClick={hasCrop ? handleCropReset : undefined}
          title={hasCrop ? 'Drag to move · Double-click to reset crop' : 'Drag to move'}
        />

        {/* Crop handle — left */}
        <div
          style={{
            ...handleStyle('ew-resize'),
            left: cropL - HANDLE_OFFSET,
            top: cropT + cropH / 2 - HANDLE_LONG / 2,
            width: HANDLE_SHORT,
            height: HANDLE_LONG,
          }}
          onMouseDown={(e) => handleCropMouseDown(e, 'left')}
          title="Crop left"
        />
        {/* Crop handle — right */}
        <div
          style={{
            ...handleStyle('ew-resize'),
            left: cropL + cropW - HANDLE_OFFSET,
            top: cropT + cropH / 2 - HANDLE_LONG / 2,
            width: HANDLE_SHORT,
            height: HANDLE_LONG,
          }}
          onMouseDown={(e) => handleCropMouseDown(e, 'right')}
          title="Crop right"
        />
        {/* Crop handle — top */}
        <div
          style={{
            ...handleStyle('ns-resize'),
            left: cropL + cropW / 2 - HANDLE_LONG / 2,
            top: cropT - HANDLE_OFFSET,
            width: HANDLE_LONG,
            height: HANDLE_SHORT,
          }}
          onMouseDown={(e) => handleCropMouseDown(e, 'top')}
          title="Crop top"
        />
        {/* Crop handle — bottom */}
        <div
          style={{
            ...handleStyle('ns-resize'),
            left: cropL + cropW / 2 - HANDLE_LONG / 2,
            top: cropT + cropH - HANDLE_OFFSET,
            width: HANDLE_LONG,
            height: HANDLE_SHORT,
          }}
          onMouseDown={(e) => handleCropMouseDown(e, 'bottom')}
          title="Crop bottom"
        />
      </div>
      </div>
    </div>
  );
}
