import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { getPalette } from '../visualizer/palettes.js';
import type { Bias } from './Sidebar.js';
import VisualPickerPreviewCanvas, { type PreviewRenderer } from './VisualPickerPreviewCanvas.js';

const CARD_W = 180;
const CARD_H = 100;

export type PickerPreviewData<T extends string> = Record<T, {
  label: { en: string; ru: string };
  icon: string;
  audioBias: Bias;
}>;

function PickerCard<T extends string>({
  item,
  palette,
  selected,
  label,
  onClick,
  bias,
  createRenderer,
  sensitivity,
  initialDelayMs,
  onDelete,
  deleteTitle,
}: {
  item: T;
  palette: string[];
  selected: boolean;
  label: string;
  onClick: () => void;
  bias: Bias;
  createRenderer: (item: T) => PreviewRenderer;
  sensitivity?: number;
  initialDelayMs: number;
  onDelete?: () => void;
  deleteTitle?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const hoverTimeoutRef = useRef<number>(0);
  // Particle/CA-based effects start from a cold/empty state and only build up visible content
  // over several frames (e.g. fire's heat propagates one grid row per frame). 3D cards need
  // extra static frames for a different reason: time for the lazily-loaded three.js module to
  // resolve before the renderer can draw anything at all. Items here are the `AddVisualKey`
  // format used by AddVisualLayerModal (`effect:<name>` / `3d:<name>`), not bare effect names.
  const needsSparsePreviewWarmup = item === 'effect:randomshapes' || item === 'effect:laserbeams'
    || item === 'effect:paletteblink' || item === 'effect:fire' || item.startsWith('3d:');

  useEffect(() => () => window.clearTimeout(hoverTimeoutRef.current), []);

  // Delay starting the preview animation so quickly passing the mouse over many
  // cards (e.g. scanning the grid) doesn't spin up/tear down a render loop for each.
  const handleMouseEnter = () => {
    window.clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = window.setTimeout(() => setHovered(true), 120);
  };
  const handleMouseLeave = () => {
    window.clearTimeout(hoverTimeoutRef.current);
    setHovered(false);
  };

  return (
    <div
      className={`effect-card${selected ? ' effect-card--selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      title={label}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <VisualPickerPreviewCanvas
        item={item}
        palette={palette}
        bias={bias}
        createRenderer={createRenderer}
        width={CARD_W}
        height={CARD_H}
        animated={hovered}
        sensitivity={sensitivity}
        staticFrameCount={needsSparsePreviewWarmup ? 24 : 1}
        staticFrameStepSec={1 / 24}
        initialDelayMs={initialDelayMs}
        className="effect-card-canvas"
      />
      <span className="effect-card-label">{label}</span>
      {onDelete && (
        <button
          type="button"
          className="effect-card-delete"
          title={deleteTitle}
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}

interface Props<T extends string> {
  title: string;
  current?: T;
  paletteName: string;
  customPalette?: string[];
  items: T[];
  onSelect: (item: T) => void;
  onClose: () => void;
  previewData: PickerPreviewData<T>;
  lang: 'en' | 'ru';
  createRenderer: (item: T) => PreviewRenderer;
  isSecondaryItem?: (item: T) => boolean;
  secondarySectionTitle?: string;
  /** Per-item preview sensitivity when items mix content that needs different fake-audio scaling; a plain number applies to all items. */
  sensitivity?: number | ((item: T) => number | undefined);
  /** When provided, primary items are grouped into labeled sections instead of one flat grid. */
  getCategory?: (item: T) => string | undefined;
  categoryOrder?: string[];
  categoryLabel?: (key: string) => string;
  /** When both are provided, deletable items (e.g. a user's own saved effects) get a small trash
   * icon overlaid on the card instead of every item being purely a selection target. */
  isDeletableItem?: (item: T) => boolean;
  onDeleteItem?: (item: T) => void;
  deleteTitle?: string | ((item: T) => string);
  /** Per-card palette override — e.g. each effect previewed in its own default colors instead of
   * the shared one, while the layer hasn't had a palette explicitly picked yet. Falls back to the
   * shared `palette` (from paletteName/customPalette) wherever it returns undefined. */
  getItemPalette?: (item: T) => string[] | undefined;
}

export default function VisualPickerModal<T extends string>({
  title,
  current,
  paletteName,
  customPalette,
  items,
  onSelect,
  onClose,
  previewData,
  lang,
  createRenderer,
  isSecondaryItem,
  secondarySectionTitle,
  sensitivity,
  getCategory,
  categoryOrder,
  categoryLabel,
  isDeletableItem,
  onDeleteItem,
  deleteTitle,
  getItemPalette,
}: Props<T>) {
  const palette = useMemo(
    () => paletteName === 'custom' && customPalette?.length ? customPalette : getPalette(paletteName),
    [paletteName, customPalette],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const primaryItems = useMemo(
    () => items.filter((item) => !(isSecondaryItem?.(item) ?? false)),
    [items, isSecondaryItem],
  );
  const secondaryItems = useMemo(
    () => items.filter((item) => isSecondaryItem?.(item) ?? false),
    [items, isSecondaryItem],
  );

  const primaryGroups = useMemo(() => {
    if (!getCategory) return null;
    const buckets = new Map<string, T[]>();
    for (const item of primaryItems) {
      const key = getCategory(item) ?? '';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(item);
    }
    const order = categoryOrder ?? [];
    const orderedKeys = [
      ...order.filter((key) => buckets.has(key)),
      ...[...buckets.keys()].filter((key) => !order.includes(key)),
    ];
    return orderedKeys.map((key) => ({ key, items: buckets.get(key)! }));
  }, [primaryItems, getCategory, categoryOrder]);

  // Shared across every renderCards() call in this render pass, so cards keep a distinct,
  // increasing stagger delay regardless of which category/section they end up in.
  let cardOrderIndex = 0;

  const renderCards = (list: T[]) => list.map((item) => {
    const index = cardOrderIndex++;
    return (
      <PickerCard
        key={item}
        item={item}
        palette={getItemPalette?.(item) ?? palette}
        selected={item === current}
        label={previewData[item].label[lang]}
        bias={previewData[item].audioBias}
        createRenderer={createRenderer}
        onClick={() => { onSelect(item); onClose(); }}
        sensitivity={typeof sensitivity === 'function' ? sensitivity(item) : sensitivity}
        initialDelayMs={Math.min(index * 12, 240)}
        onDelete={isDeletableItem?.(item) ? () => onDeleteItem?.(item) : undefined}
        deleteTitle={typeof deleteTitle === 'function' ? deleteTitle(item) : deleteTitle}
      />
    );
  });

  return (
    <div className="effect-picker-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="effect-picker-modal">
        <div className="effect-picker-header">
          <span className="effect-picker-title">{title}</span>
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="effect-picker-content">
          {primaryGroups ? (
            primaryGroups.map(({ key, items: groupItems }) => (
              <div key={key || '__uncategorized'} className="effect-picker-category">
                {key && categoryLabel && (
                  <div className="effect-picker-section-title">{categoryLabel(key)}</div>
                )}
                <div className="effect-picker-grid">
                  {renderCards(groupItems)}
                </div>
              </div>
            ))
          ) : (
            <div className="effect-picker-grid">
              {renderCards(primaryItems)}
            </div>
          )}
          {secondaryItems.length > 0 && (
            <div className="effect-picker-secondary">
              <div className="effect-picker-section-title">{secondarySectionTitle ?? 'Admin'}</div>
              <div className="effect-picker-grid effect-picker-grid--secondary">
                {renderCards(secondaryItems)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
