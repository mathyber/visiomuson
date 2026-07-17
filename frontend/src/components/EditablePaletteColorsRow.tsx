import { Plus, X } from 'lucide-react';
import { useT } from '../i18n/index.js';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { normalizeHexColor } from '../layerColorRemap.js';
import { useRafThrottledCallback } from '../hooks/useRafThrottledCallback.js';

export interface EditablePaletteColorsRowProps {
  colors: string[];
  /** Prefix for stable React keys (e.g. layer id or `project-colors`). */
  reactKeyPrefix: string;
  onColorChange: (index: number, newHex: string) => void;
  onColorRemove: (index: number) => void;
  onColorAdd: () => void;
  onColorReorder?: (fromIndex: number, toIndex: number) => void;
  /**
   * When false (default), the last swatch cannot be removed (layer palette).
   * When true, removing the last swatch is delegated to the parent (project colors → fallback).
   */
  allowRemoveLast?: boolean;
  /** When set, the "add color" button is disabled once `colors.length` reaches this. */
  maxColors?: number;
  /** Rendered as the first item in the row, before the first color swatch. */
  leading?: ReactNode;
}

export default function EditablePaletteColorsRow({
  colors,
  reactKeyPrefix,
  onColorChange,
  onColorRemove,
  onColorAdd,
  onColorReorder,
  allowRemoveLast = false,
  maxColors,
  leading,
}: EditablePaletteColorsRowProps) {
  const { t } = useT();
  const canRemove = allowRemoveLast ? colors.length > 0 : colors.length > 1;
  const canAdd = maxColors == null || colors.length < maxColors;
  const throttledColorChange = useRafThrottledCallback(onColorChange);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragStartIndex, setDragStartIndex] = useState<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const handleDragStart = (index: number, event: DragEvent<HTMLDivElement>) => {
    if (!onColorReorder) return;
    setDragStartIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));

    const dragIcon = new Image();
    dragIcon.src = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
    event.dataTransfer.setDragImage(dragIcon, 0, 0);
  };

  const handleDragOver = (index: number, event: DragEvent<HTMLDivElement>) => {
    if (!onColorReorder || index === dragStartIndex) return;
    event.preventDefault();
    setDragOverIndex(index);
  };

  const handleDragLeave = (index: number, event: DragEvent<HTMLDivElement>) => {
    if (!onColorReorder || index === dragStartIndex) return;
    event.preventDefault();
    if (dragOverIndex === index) {
      setDragOverIndex(null);
    }
  };

  const handleDragEnd = () => {
    if (!onColorReorder) return;
    setDragOverIndex(null);
    setDragStartIndex(null);
  };

  const handleDrop = (index: number, event: DragEvent<HTMLDivElement>) => {
    if (!onColorReorder) return;
    event.preventDefault();
    const sourceIndex = Number(event.dataTransfer.getData('text/plain'));
    setDragOverIndex(null);
    if (Number.isFinite(sourceIndex) && sourceIndex !== index) {
      onColorReorder(sourceIndex, index);
    }
  };

  const handleTouchDragStart = (index: number, event: React.PointerEvent<HTMLDivElement>) => {
    if (!onColorReorder || event.pointerType === 'mouse') return;
    if ((event.target as HTMLElement).closest('button')) return;

    const startX = event.clientX;
    const startY = event.clientY;
    let hasMoved = false;
    let currentOverIndex = index;
    event.currentTarget.setPointerCapture?.(event.pointerId);

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!hasMoved && Math.hypot(dx, dy) < 8) return;

      ev.preventDefault();
      if (!hasMoved) {
        hasMoved = true;
        setDragStartIndex(index);
        setDragOverIndex(index);
      }

      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const item = target?.closest<HTMLElement>('[data-color-index]');
      if (!item) return;
      const nextIndex = Number(item.dataset.colorIndex);
      if (!Number.isFinite(nextIndex)) return;
      currentOverIndex = nextIndex;
      setDragOverIndex(nextIndex);
    };

    const onPointerUp = () => {
      if (hasMoved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => { suppressNextClickRef.current = false; }, 0);
        if (currentOverIndex !== index) {
          onColorReorder(index, currentOverIndex);
        }
      }
      setDragOverIndex(null);
      setDragStartIndex(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressNextClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="custom-palette-row">
      {leading}
      {colors.map((color, colorIdx) => {
        const safe = normalizeHexColor(color) ?? '#ffffff';
        return (
          <div
            key={`${reactKeyPrefix}-color-${colorIdx}`}
            data-color-index={colorIdx}
            className={`custom-color${dragOverIndex === colorIdx ? ' drag-over' : ''}${onColorReorder ? ' draggable' : ''}`}
            draggable={Boolean(onColorReorder)}
            onDragStart={(event) => handleDragStart(colorIdx, event)}
            onDragOver={(event) => handleDragOver(colorIdx, event)}
            onDragLeave={(event) => handleDragLeave(colorIdx, event)}
            onDragEnd={handleDragEnd}
            onDrop={(event) => handleDrop(colorIdx, event)}
            onPointerDown={(event) => handleTouchDragStart(colorIdx, event)}
            onClickCapture={handleClickCapture}
          >
            <input
              type="color"
              draggable={false}
              value={safe}
              title={color}
              onChange={(e) => throttledColorChange(colorIdx, e.target.value)}
            />
            {canRemove && (
              <button
                type="button"
                draggable={false}
                className="color-remove"
                title={t('removeColor')}
                aria-label={t('removeColor')}
                onClick={() => onColorRemove(colorIdx)}
              >
                <X size={10} strokeWidth={3} />
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="color-add"
        disabled={!canAdd}
        title={t('addColor')}
        aria-label={t('addColor')}
        onClick={onColorAdd}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
