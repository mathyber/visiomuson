import { useT } from '../i18n/index.js';
import { useState, type DragEvent } from 'react';
import { normalizeHexColor } from '../layerColorRemap.js';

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
}

export default function EditablePaletteColorsRow({
  colors,
  reactKeyPrefix,
  onColorChange,
  onColorRemove,
  onColorAdd,
  onColorReorder,
  allowRemoveLast = false,
}: EditablePaletteColorsRowProps) {
  const { t } = useT();
  const canRemove = allowRemoveLast ? colors.length > 0 : colors.length > 1;
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragStartIndex, setDragStartIndex] = useState<number | null>(null);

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

  return (
    <div className="custom-palette-row">
      {colors.map((color, colorIdx) => {
        const safe = normalizeHexColor(color) ?? '#ffffff';
        return (
          <div
            key={`${reactKeyPrefix}-color-${colorIdx}`}
            className={`custom-color${dragOverIndex === colorIdx ? ' drag-over' : ''}${onColorReorder ? ' draggable' : ''}`}
            draggable={Boolean(onColorReorder)}
            onDragStart={(event) => handleDragStart(colorIdx, event)}
            onDragOver={(event) => handleDragOver(colorIdx, event)}
            onDragLeave={(event) => handleDragLeave(colorIdx, event)}
            onDragEnd={handleDragEnd}
            onDrop={(event) => handleDrop(colorIdx, event)}
          >
            <input
              type="color"
              draggable={false}
              value={safe}
              title={color}
              onChange={(e) => onColorChange(colorIdx, e.target.value)}
            />
            <button
              type="button"
              draggable={false}
              className="color-remove"
              disabled={!canRemove}
              onClick={() => {
                if (!canRemove) return;
                onColorRemove(colorIdx);
              }}
            >
              ×
            </button>
          </div>
        );
      })}
      <button type="button" className="color-add" onClick={onColorAdd}>
        + {t('addColor')}
      </button>
    </div>
  );
}
