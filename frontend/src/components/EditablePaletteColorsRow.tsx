import { useT } from '../i18n/index.js';
import { normalizeHexColor } from '../layerColorRemap.js';

export interface EditablePaletteColorsRowProps {
  colors: string[];
  /** Prefix for stable React keys (e.g. layer id or `project-colors`). */
  reactKeyPrefix: string;
  onColorChange: (index: number, newHex: string) => void;
  onColorRemove: (index: number) => void;
  onColorAdd: () => void;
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
  allowRemoveLast = false,
}: EditablePaletteColorsRowProps) {
  const { t } = useT();
  const canRemove = allowRemoveLast ? colors.length > 0 : colors.length > 1;

  return (
    <div className="custom-palette-row">
      {colors.map((color, colorIdx) => {
        const safe = normalizeHexColor(color) ?? '#ffffff';
        return (
          <div key={`${reactKeyPrefix}-color-${colorIdx}`} className="custom-color">
            <input
              type="color"
              value={safe}
              title={color}
              onChange={(e) => onColorChange(colorIdx, e.target.value)}
            />
            <button
              type="button"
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
