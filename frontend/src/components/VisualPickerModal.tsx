import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ImageOff, Search, Star, Trash2, X } from 'lucide-react';
import { Grid, getScrollbarSize, type CellComponentProps } from 'react-window';
import { getPalette } from '../visualizer/palettes.js';
import type { Bias } from './Sidebar.js';
import { useElementSize } from './useElementSize.js';
import VisualPickerPreviewCanvas, { type PreviewRenderer } from './VisualPickerPreviewCanvas.js';

const CARD_W = 180;
const CARD_H = 100;
// Column/row pitch for the virtualized grid — the real card footprint (200x140, see
// `.effect-card` in styles.css) plus a 12px gap, matching the old CSS-grid `gap: 12px`.
const CELL_W = 212;
const CELL_H = 152;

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
  isFavorite,
  onToggleFavorite,
  favoriteTitle,
  isStatic,
  thumbnailUrl,
  hoverVideoUrl,
  badge,
  badgeTitle,
  deleteAction,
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
  isFavorite: boolean;
  onToggleFavorite?: () => void;
  favoriteTitle?: string;
  /** AI-sourced items (saved/global) render a static thumbnail instead of a live renderer, and
   * never animate on hover — see CLAUDE.md's picker-scaling notes for why. */
  isStatic: boolean;
  thumbnailUrl?: string;
  /** Static items only — plays over the thumbnail while hovered (e.g. a saved layer template's
   * preview clip). */
  hoverVideoUrl?: string;
  badge?: ReactNode;
  badgeTitle?: string;
  deleteAction?: { onDelete: () => void; title?: string; disabled?: boolean };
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
    if (isStatic && !hoverVideoUrl) return;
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
      {isStatic ? (
        <>
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              className="effect-card-canvas"
              width={CARD_W}
              height={CARD_H}
              loading="lazy"
              decoding="async"
              alt=""
            />
          ) : (
            <div className="effect-card-thumb-placeholder"><ImageOff size={20} /></div>
          )}
          {hovered && hoverVideoUrl && (
            <video
              className="effect-card-canvas layer-template-preview-video"
              src={hoverVideoUrl}
              autoPlay
              muted
              loop
              playsInline
              preload="none"
              aria-hidden="true"
            />
          )}
        </>
      ) : (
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
      )}
      <span className="effect-card-label">{label}</span>
      {badge && <span className="effect-card-badge" title={badgeTitle}>{badge}</span>}
      {onToggleFavorite && (
        <button
          type="button"
          className={`effect-card-favorite${isFavorite ? ' effect-card-favorite--active' : ''}`}
          title={favoriteTitle}
          onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
        >
          <Star size={12} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
      {deleteAction && (
        <button
          type="button"
          className="layer-template-delete btn-icon"
          title={deleteAction.title}
          disabled={deleteAction.disabled}
          onClick={(e) => { e.stopPropagation(); deleteAction.onDelete(); }}
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );
}

/** A single tab in the picker — replaces the old getCategory/categoryOrder bucket model, which
 * couldn't express an item (e.g. a favorited effect) appearing in more than one group at once. */
export interface PickerTab<T extends string> {
  key: string;
  label: string;
  items: T[];
  /** Shown instead of the grid when `items` is empty. */
  emptyState?: ReactNode;
}

interface GridCellData<T extends string> {
  items: T[];
  columnCount: number;
  renderCard: (item: T, index: number) => ReactNode;
}

function VirtualizedCardGrid<T extends string>({
  items,
  renderCard,
}: {
  items: T[];
  renderCard: (item: T, index: number) => ReactNode;
}) {
  const [containerRef, { width, height }] = useElementSize<HTMLDivElement>();

  const CellComponent = useCallback((props: CellComponentProps<GridCellData<T>>) => {
    const { rowIndex, columnIndex, style, items: cellItems, columnCount, renderCard: cellRenderCard } = props;
    const index = rowIndex * columnCount + columnIndex;
    const item = cellItems[index];
    return <div style={style} className="effect-picker-cell">{item ? cellRenderCard(item, index) : null}</div>;
  }, []);

  const rowCountFor = (colCount: number) => Math.ceil(items.length / colCount);
  // react-window renders its own vertical scrollbar inside the box we give it via `style`, which
  // eats into the horizontal space actually available to cells — sizing columns off the raw
  // measured width (before that reservation) makes each row a scrollbar's-width too wide and
  // triggers an unwanted horizontal scrollbar. Only reserve the space when content will actually
  // overflow vertically (rowCount * CELL_H > height); most systems' overlay scrollbars report 0
  // anyway, so this is a no-op there.
  const provisionalColumnCount = width > 0 ? Math.max(1, Math.floor(width / CELL_W)) : 1;
  const willScrollVertically = rowCountFor(provisionalColumnCount) * CELL_H > height;
  const availableWidth = willScrollVertically ? Math.max(0, width - getScrollbarSize()) : width;
  const columnCount = availableWidth > 0 ? Math.max(1, Math.floor(availableWidth / CELL_W)) : 1;
  const columnWidth = availableWidth > 0 ? availableWidth / columnCount : CELL_W;
  const rowCount = rowCountFor(columnCount);
  const cellProps = useMemo<GridCellData<T>>(
    () => ({ items, columnCount, renderCard }),
    [items, columnCount, renderCard],
  );

  return (
    <div className="effect-picker-grid-wrapper" ref={containerRef}>
      {width > 0 && height > 0 && rowCount > 0 && (
        <Grid
          cellComponent={CellComponent}
          cellProps={cellProps}
          columnCount={columnCount}
          columnWidth={columnWidth}
          rowCount={rowCount}
          rowHeight={CELL_H}
          style={{ width, height }}
          overscanCount={4}
        />
      )}
    </div>
  );
}

interface Props<T extends string> {
  title: string;
  current?: T;
  paletteName: string;
  customPalette?: string[];
  tabs: PickerTab<T>[];
  /** Which tab is shown first — the Favorites tab in practice (see AddVisualLayerModal.tsx). */
  defaultTabKey?: string;
  onSelect: (item: T) => void;
  onClose: () => void;
  previewData: PickerPreviewData<T>;
  lang: 'en' | 'ru';
  createRenderer: (item: T) => PreviewRenderer;
  /** Per-item preview sensitivity when items mix content that needs different fake-audio scaling; a plain number applies to all items. */
  sensitivity?: number | ((item: T) => number | undefined);
  /** Per-card palette override — e.g. each effect previewed in its own default colors instead of
   * the shared one, while the layer hasn't had a palette explicitly picked yet. Falls back to the
   * shared `palette` (from paletteName/customPalette) wherever it returns undefined. */
  getItemPalette?: (item: T) => string[] | undefined;
  isFavorite?: (item: T) => boolean;
  onToggleFavorite?: (item: T) => void;
  favoriteTitle?: string | ((item: T) => string);
  /** AI-sourced items (saved/global effects) get a static thumbnail + badge instead of a live
   * renderer — see CLAUDE.md's picker-scaling notes. */
  isStaticThumbnailItem?: (item: T) => boolean;
  getThumbnailUrl?: (item: T) => string | undefined;
  /** Static items only — hover-preview video URL (e.g. a saved layer template's preview clip),
   * shown instead of the static thumbnail while the card is hovered. */
  getHoverVideoUrl?: (item: T) => string | undefined;
  badgeForItem?: (item: T) => ReactNode | undefined;
  badgeTitle?: string;
  /** Per-item delete button (top-right trash icon), e.g. admin-only layer-template deletion.
   * Return undefined to hide the button for that item. */
  getDeleteAction?: (item: T) => { onDelete: () => void; title?: string; disabled?: boolean } | undefined;
  /** Searches by label across every item in every tab (favorites included), not just the active
   * tab — omit to hide the search box entirely. */
  searchPlaceholder?: string;
  searchNoResultsLabel?: string;
}

export default function VisualPickerModal<T extends string>({
  title,
  current,
  paletteName,
  customPalette,
  tabs,
  defaultTabKey,
  onSelect,
  onClose,
  previewData,
  lang,
  createRenderer,
  sensitivity,
  getItemPalette,
  isFavorite,
  onToggleFavorite,
  favoriteTitle,
  isStaticThumbnailItem,
  getThumbnailUrl,
  getHoverVideoUrl,
  badgeForItem,
  badgeTitle,
  getDeleteAction,
  searchPlaceholder,
  searchNoResultsLabel,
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

  const [activeTabKey, setActiveTabKey] = useState(defaultTabKey ?? tabs[0]?.key);
  const activeTab = tabs.find((tab) => tab.key === activeTabKey) ?? tabs[0];

  const [searchQuery, setSearchQuery] = useState('');
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const isSearching = trimmedQuery.length > 0;

  // Every item across every tab (favorites included), deduped — a card can legitimately appear in
  // both its category tab and Favorites, but search should only ever match it once.
  const allItems = useMemo(() => {
    const seen = new Set<T>();
    const out: T[] = [];
    for (const tab of tabs) {
      for (const item of tab.items) if (!seen.has(item)) { seen.add(item); out.push(item); }
    }
    return out;
  }, [tabs]);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    return allItems.filter((item) => previewData[item]?.label[lang]?.toLowerCase().includes(trimmedQuery));
  }, [isSearching, allItems, previewData, lang, trimmedQuery]);

  const renderCard = useCallback((item: T, index: number): ReactNode => (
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
      isFavorite={isFavorite?.(item) ?? false}
      onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(item) : undefined}
      favoriteTitle={typeof favoriteTitle === 'function' ? favoriteTitle(item) : favoriteTitle}
      isStatic={isStaticThumbnailItem?.(item) ?? false}
      thumbnailUrl={getThumbnailUrl?.(item)}
      hoverVideoUrl={getHoverVideoUrl?.(item)}
      badge={badgeForItem?.(item)}
      badgeTitle={badgeTitle}
      deleteAction={getDeleteAction?.(item)}
    />
  ), [
    palette, current, previewData, lang, createRenderer, onSelect, onClose, sensitivity,
    getItemPalette, isFavorite, onToggleFavorite, favoriteTitle,
    isStaticThumbnailItem, getThumbnailUrl, getHoverVideoUrl, badgeForItem, badgeTitle, getDeleteAction,
  ]);

  return createPortal(
    <div className="effect-picker-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="effect-picker-modal">
        <div className="effect-picker-header">
          <span className="modal-title">{title}</span>
          {searchPlaceholder !== undefined && (
            <div className="effect-picker-search">
              <Search size={13} className="effect-picker-search-icon" />
              <input
                type="text"
                className="effect-picker-search-input"
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="effect-picker-search-clear"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        {isSearching ? (
          <div className="effect-picker-tab-panel">
            {searchResults.length === 0 ? (
              <div className="effect-picker-empty">{searchNoResultsLabel}</div>
            ) : (
              <VirtualizedCardGrid items={searchResults} renderCard={renderCard} />
            )}
          </div>
        ) : (
          <>
            <div className="effect-picker-tabs" role="tablist">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={tab.key === activeTab?.key}
                  className={`effect-picker-tab${tab.key === activeTab?.key ? ' effect-picker-tab--active' : ''}`}
                  onClick={() => setActiveTabKey(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {activeTab && (
              <div className="effect-picker-tab-panel" role="tabpanel">
                {activeTab.items.length === 0 ? (
                  <div className="effect-picker-empty">{activeTab.emptyState}</div>
                ) : (
                  <VirtualizedCardGrid items={activeTab.items} renderCard={renderCard} />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
