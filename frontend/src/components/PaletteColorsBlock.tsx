import { Palette, Pencil, Plus, Shuffle, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getPalette, getPaletteNames } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useUserPalettes } from './UserPalettesContext.js';
import { normalizeHexColor } from '../layerColorRemap.js';
import { randomCustomPalette } from '../layers/randomizeLayers.js';
import EditablePaletteColorsRow from './EditablePaletteColorsRow.js';

/** Order-sensitive equality — a reversed/reordered palette counts as a different palette. */
function colorsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((c, i) => (normalizeHexColor(c) ?? c) === (normalizeHexColor(b[i]!) ?? b[i]));
}

export interface PaletteColorsBlockProps {
  reactKeyPrefix: string;
  colors: string[];
  /** Replaces the whole color array — used for both built-in preset selection and applying a
   * saved user palette, so callers only need one "replace all colors" handler. */
  onColorsApply: (colors: string[]) => void;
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
  onColorsApply,
  onColorChange,
  onColorRemove,
  onColorAdd,
  onColorReorder,
  allowRemoveLast = false,
  maxColors,
  containerStyle,
}: PaletteColorsBlockProps) {
  const { t } = useT();
  const { user } = useAuth();
  const { palettes: userPalettes, save, rename, remove } = useUserPalettes();
  const [showPalettePresets, setShowPalettePresets] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const palettePopupRef = useRef<HTMLDivElement | null>(null);
  const presetNames = getPaletteNames();

  useEffect(() => {
    if (!showPalettePresets) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!palettePopupRef.current) return;
      if (!palettePopupRef.current.contains(event.target as Node)) {
        setShowPalettePresets(false);
        setRenamingId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showPalettePresets]);

  const commitRename = (id: string) => {
    const name = renameValue.trim();
    setRenamingId(null);
    if (name) rename(id, name).catch(() => {});
  };

  const alreadySaved = colors.length > 0 && (
    userPalettes.some((p) => colorsEqual(p.colors, colors))
    || presetNames.some((name) => colorsEqual(getPalette(name), colors))
  );

  const handleSaveCurrent = () => {
    if (colors.length === 0 || alreadySaved) return;
    const name = `${t('paletteDefaultName')} ${userPalettes.length + 1}`;
    save(name, colors).catch(() => {});
  };

  const paletteButton = (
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
          {user?.emailVerified && (
            <>
              <div className="palette-presets-inline-grid">
                <button
                  type="button"
                  className="palette-preset-option palette-save-current-option"
                  title={alreadySaved ? t('paletteAlreadySaved') : t('saveCurrentPalette')}
                  disabled={colors.length === 0 || alreadySaved}
                  onClick={handleSaveCurrent}
                >
                  <span className="palette-preset-swatch palette-save-current-swatch">
                    <Plus size={14} />
                  </span>
                  <span className="palette-preset-name">{t('saveCurrentPaletteShort')}</span>
                </button>
                {userPalettes.map((p) => {
                  const gradient = p.colors.length > 0
                    ? `linear-gradient(90deg, ${p.colors.join(', ')})`
                    : 'transparent';
                  return (
                    <div
                      key={p.id}
                      className="palette-preset-option palette-user-option"
                      title={p.name}
                      onClick={() => {
                        onColorsApply(p.colors);
                        setShowPalettePresets(false);
                      }}
                    >
                      <span className="palette-preset-swatch" style={{ background: gradient }} />
                      {renamingId === p.id ? (
                        <input
                          className="palette-preset-rename-input"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => commitRename(p.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(p.id);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                        />
                      ) : (
                        <span className="palette-preset-name">{p.name}</span>
                      )}
                      <div className="palette-user-actions">
                        <button
                          type="button"
                          className="palette-user-action-btn"
                          title={t('renamePalette')}
                          aria-label={t('renamePalette')}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingId(p.id);
                            setRenameValue(p.name);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="palette-user-action-btn palette-user-action-btn--danger"
                          title={t('deletePalette')}
                          aria-label={t('deletePalette')}
                          onClick={(e) => {
                            e.stopPropagation();
                            remove(p.id).catch(() => {});
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div className="palette-presets-inline-grid">
            <button
              type="button"
              className="palette-preset-option"
              title={t('randomPalette')}
              onClick={() => onColorsApply(randomCustomPalette())}
            >
              <span className="palette-preset-swatch palette-save-current-swatch">
                <Shuffle size={12} />
              </span>
              <span className="palette-preset-name">{t('randomPaletteShort')}</span>
            </button>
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
                    onColorsApply(presetColors);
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
  );

  return (
    <div className="custom-palette" style={containerStyle}>
      <div className="custom-palette-header">
        <span className="sb-slider-label">{t('paletteColorsTitle')}</span>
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
        leading={paletteButton}
      />
    </div>
  );
}
