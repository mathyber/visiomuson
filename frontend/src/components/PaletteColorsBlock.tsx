import { Palette } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getPalette, getPaletteNames } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import EditablePaletteColorsRow from './EditablePaletteColorsRow.js';

export interface PaletteColorsBlockProps {
  reactKeyPrefix: string;
  colors: string[];
  onPresetSelect: (presetName: string) => void;
  onColorChange: (index: number, newHex: string) => void;
  onColorRemove: (index: number) => void;
  onColorAdd: () => void;
  onColorReorder?: (fromIndex: number, toIndex: number) => void;
  allowRemoveLast?: boolean;
  /** When set, the "add color" button is disabled once `colors.length` reaches this. */
  maxColors?: number;
  /** Optional wrapper style (e.g. margin in project section). */
  containerStyle?: CSSProperties;
}

export default function PaletteColorsBlock({
  reactKeyPrefix,
  colors,
  onPresetSelect,
  onColorChange,
  onColorRemove,
  onColorAdd,
  onColorReorder,
  allowRemoveLast = false,
  maxColors,
  containerStyle,
}: PaletteColorsBlockProps) {
  const { t } = useT();
  const [showPalettePresets, setShowPalettePresets] = useState(false);
  const palettePopupRef = useRef<HTMLDivElement | null>(null);
  const presetNames = getPaletteNames();

  useEffect(() => {
    if (!showPalettePresets) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!palettePopupRef.current) return;
      if (!palettePopupRef.current.contains(event.target as Node)) {
        setShowPalettePresets(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showPalettePresets]);

  return (
    <div className="custom-palette" style={containerStyle}>
      <div className="custom-palette-header">
        <span className="custom-palette-title">{t('paletteColorsTitle')}</span>
        <div className="palette-picker-anchor" ref={palettePopupRef}>
          <button
            type="button"
            className={`sb-reset-btn btn-icon palette-choose-button-icon${showPalettePresets ? ' active' : ''}`}
            onClick={() => setShowPalettePresets((v) => !v)}
            aria-expanded={showPalettePresets}
            title={t('choosePalette')}
            aria-label={t('choosePalette')}
          >
            <Palette size={12} />
          </button>
          {showPalettePresets && (
            <div className="palette-presets-popup">
              <div className="palette-presets-inline-grid">
                {presetNames.map((name) => {
                  const presetColors = getPalette(name);
                  const gradient = `linear-gradient(90deg, ${presetColors.join(', ')})`;
                  const displayName = name.charAt(0).toUpperCase() + name.slice(1);
                  return (
                    <button
                      key={name}
                      type="button"
                      className="palette-preset-option"
                      title={displayName}
                      onClick={() => {
                        onPresetSelect(name);
                        setShowPalettePresets(false);
                      }}
                    >
                      <span className="palette-preset-swatch" style={{ background: gradient }} />
                      <span className="palette-preset-name">{displayName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      <EditablePaletteColorsRow
        reactKeyPrefix={reactKeyPrefix}
        colors={colors}
        allowRemoveLast={allowRemoveLast}
        maxColors={maxColors}
        onColorChange={onColorChange}
        onColorRemove={onColorRemove}
        onColorAdd={onColorAdd}
        onColorReorder={onColorReorder}
      />
    </div>
  );
}
