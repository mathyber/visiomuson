import { useEffect, useRef, useState } from 'react';
import { Captions, Code2, Copy, Dices, Eye, EyeOff, ImagePlus, Layers, Pentagon, Plus, Sparkle, Type, Wand2, X } from 'lucide-react';
import type { GlobalAiEffect, Layer, SavedAiEffect } from '../../api/client.js';
import { resolveLayerOpacity } from '@shared/renderUtils.js';
import type { TranslationKey } from '../../i18n/index.js';
import type { EffectName } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import type { ThreeDEffectName } from '../../visualizer/threeDEffects/registry.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from '../threeDPreviewData.js';
import SidebarSection from '../SidebarSection.js';
import { IconWithPlus } from '../IconWithPlus.js';
import AddVisualLayerModal from '../AddVisualLayerModal.js';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { getLayerDisplayName, renderLayerPreview } from './layerPresentation.js';

/** Minimum breathing room (px) the add-more menu must keep below the viewport edge to still open
 * downward — mirrors `ModuleChainList.tsx`'s `MENU_EDGE_MARGIN` for its own add-step menu. */
const MENU_EDGE_MARGIN = 12;

type Translate = (key: TranslationKey) => string;

interface Props {
  layers: Layer[];
  reversedLayers: Layer[];
  activeLayerId?: string | null;
  dragOverIdx: number | null;
  lang: 'ru' | 'en';
  t: Translate;
  userRole?: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  isGuest?: boolean;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  threeDEffectPreviewData: ThreeDEffectPreviewData;
  resolvePalette: (layer: Layer) => string[];
  timelineMode: boolean;
  onLayerAdd: (type: 'effect' | 'spectrum' | 'image' | 'text' | 'shape' | 'subtitles' | '3d', variant?: EffectName | SpectrumStyle | ThreeDEffectName) => void;
  onSavedAiEffectLayerAdd?: (effect: SavedAiEffect) => void;
  onGlobalAiEffectLayerAdd?: (effect: GlobalAiEffect) => void;
  /** Admin-only "own code" layer (customCode.ts) — hidden in the "+" menu rather than given its
   * own toolbar button, since it's a developer tool, not part of the normal add-a-layer flow. */
  onCustomCodeLayerAdd?: () => void;
  onLayersRandomize: () => void;
  onLayerTemplateAdd: () => void;
  onLayerSelect?: (id: string) => void;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerRemove: (id: string) => void;
  onLayerReorder: (from: number, to: number) => void;
  dragIdxRef: React.MutableRefObject<number | null>;
  setDragOverIdx: (value: number | null) => void;
  markAddPending: () => void;
}

export default function LayersListSection({
  layers,
  reversedLayers,
  activeLayerId,
  dragOverIdx,
  lang,
  t,
  userRole = 'user',
  aiEffectsEnabled = false,
  isGuest = false,
  effectLayerPreviewData,
  spectrumStylePreviewData,
  threeDEffectPreviewData,
  resolvePalette,
  timelineMode,
  onLayerAdd,
  onSavedAiEffectLayerAdd,
  onGlobalAiEffectLayerAdd,
  onCustomCodeLayerAdd,
  onLayersRandomize,
  onLayerTemplateAdd,
  onLayerSelect,
  onLayerChange,
  onLayerCopy,
  onLayerRemove,
  onLayerReorder,
  dragIdxRef,
  setDragOverIdx,
  markAddPending,
}: Props) {
  const [addVisualOpen, setAddVisualOpen] = useState(false);

  // "+" add-more menu (subtitles/shape/layer template) — same hover-reveal dropdown pattern as
  // ModuleChainList.tsx's add-step menu, reusing its CSS classes for identical look/behavior.
  const [addMoreOpen, setAddMoreOpen] = useState(false);
  const [addMoreDirection, setAddMoreDirection] = useState<'down' | 'up'>('down');
  const addMoreWrapRef = useRef<HTMLDivElement>(null);
  const addMoreMenuRef = useRef<HTMLDivElement>(null);
  const addMoreEnterTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addMoreLeaveTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useClickOutside(addMoreWrapRef, addMoreOpen, () => setAddMoreOpen(false));
  useEffect(() => () => {
    if (addMoreEnterTRef.current) clearTimeout(addMoreEnterTRef.current);
    if (addMoreLeaveTRef.current) clearTimeout(addMoreLeaveTRef.current);
  }, []);
  const openAddMoreMenu = () => {
    const wrapEl = addMoreWrapRef.current, menuEl = addMoreMenuRef.current;
    if (wrapEl && menuEl) {
      const wrapRect = wrapEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - wrapRect.bottom;
      const spaceAbove = wrapRect.top;
      const fitsBelow = spaceBelow >= menuEl.offsetHeight + MENU_EDGE_MARGIN;
      setAddMoreDirection(!fitsBelow && spaceAbove > spaceBelow ? 'up' : 'down');
    }
    setAddMoreOpen(true);
  };
  const onAddMoreAreaEnter = () => {
    if (addMoreLeaveTRef.current) { clearTimeout(addMoreLeaveTRef.current); addMoreLeaveTRef.current = null; }
    addMoreEnterTRef.current = setTimeout(openAddMoreMenu, 48);
  };
  const onAddMoreAreaLeave = () => {
    if (addMoreEnterTRef.current) { clearTimeout(addMoreEnterTRef.current); addMoreEnterTRef.current = null; }
    addMoreLeaveTRef.current = setTimeout(() => setAddMoreOpen(false), 180);
  };

  const startTouchLayerDrag = (e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragIdxRef.current = idx;
    let currentOverIdx = idx;
    setDragOverIdx(idx);

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const item = target?.closest<HTMLElement>('[data-layer-index]');
      if (!item) return;
      const nextIdx = Number(item.dataset.layerIndex);
      if (!Number.isFinite(nextIdx)) return;
      currentOverIdx = nextIdx;
      setDragOverIdx(nextIdx);
    };

    const onPointerUp = () => {
      if (dragIdxRef.current !== null && currentOverIdx !== dragIdxRef.current) {
        onLayerReorder(dragIdxRef.current, currentOverIdx);
      }
      dragIdxRef.current = null;
      setDragOverIdx(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  return (
    <>
    <SidebarSection title={t('layers')} noCollapse actions={
      <div className="sb-section-actions">
        {(aiEffectsEnabled || isGuest) && (
          <button
            className={`sb-reset-btn btn-icon layers-add-ai-btn${isGuest ? ' layers-add-ai-btn--locked' : ''}`}
            title={isGuest ? `${t('addAiEffectLayer')} — ${t('addAiEffectLayerGuestLocked')}` : t('addAiEffectLayer')}
            onClick={() => {
              if (isGuest) return;
              markAddPending();
              onLayerAdd('effect', 'aicustom');
            }}
          >
            <IconWithPlus icon={<Wand2 size={13} />} />
          </button>
        )}
        <button className="sb-reset-btn btn-icon" title={t('addVisualLayer')} onClick={() => setAddVisualOpen(true)}>
          <IconWithPlus icon={<Sparkle size={13} />} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('addImageLayer')} onClick={() => { markAddPending(); onLayerAdd('image'); }}>
          <ImagePlus size={13} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('addTextLayer')} onClick={() => { markAddPending(); onLayerAdd('text'); }}>
          <IconWithPlus icon={<Type size={13} />} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('randomizeLayers')} onClick={onLayersRandomize}>
          <Dices size={13} />
        </button>
        <div
          className="module-chain-add-wrap"
          ref={addMoreWrapRef}
          onMouseEnter={onAddMoreAreaEnter}
          onMouseLeave={onAddMoreAreaLeave}
        >
          <button type="button" className="sb-reset-btn btn-icon" title={t('layersAddMore')} onClick={() => addMoreOpen ? setAddMoreOpen(false) : openAddMoreMenu()}>
            <Plus size={13} />
          </button>
          <div
            ref={addMoreMenuRef}
            className={`topbar-dropdown module-chain-add-menu module-chain-add-menu--${addMoreDirection}${addMoreOpen ? ' is-open' : ''}`}
          >
            {timelineMode && (
              <button className="topbar-dropdown-item-load" onClick={() => { markAddPending(); onLayerAdd('subtitles'); setAddMoreOpen(false); }}>
                <Captions size={14} />
                <span className="topbar-dropdown-item-name">{t('addSubtitleLayer')}</span>
              </button>
            )}
            <button className="topbar-dropdown-item-load" onClick={() => { markAddPending(); onLayerAdd('shape'); setAddMoreOpen(false); }}>
              <Pentagon size={14} />
              <span className="topbar-dropdown-item-name">{t('addShapeLayer')}</span>
            </button>
            <button className="topbar-dropdown-item-load" onClick={() => { onLayerTemplateAdd(); setAddMoreOpen(false); }}>
              <Layers size={14} />
              <span className="topbar-dropdown-item-name">{t('addLayerTemplate')}</span>
            </button>
            {userRole === 'admin' && onCustomCodeLayerAdd && (
              <button className="topbar-dropdown-item-load" onClick={() => { markAddPending(); onCustomCodeLayerAdd(); setAddMoreOpen(false); }}>
                <Code2 size={14} />
                <span className="topbar-dropdown-item-name">{t('addCustomCodeLayer')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    }>
      {reversedLayers.map((layer, index) => {
        const idx = layers.length - 1 - index;
        const isVisible = layer.visible !== false;
        const isActive = layer.id === activeLayerId;
        return (
          <div
            key={layer.id}
            data-layer-index={idx}
            className={`layer-item${dragOverIdx === idx ? ' layer-drag-over' : ''}${isVisible ? '' : ' layer-hidden'}${isActive ? ' layer-active' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOverIdx(idx); }}
            onDrop={(e) => { e.preventDefault(); if (dragIdxRef.current !== null && dragIdxRef.current !== idx) { onLayerReorder(dragIdxRef.current, idx); } dragIdxRef.current = null; setDragOverIdx(null); }}
            onDragEnd={() => { dragIdxRef.current = null; setDragOverIdx(null); }}
          >
            <div
              className="layer-row"
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = idx; }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => onLayerSelect?.(layer.id)}
            >
              <div
                className="layer-drag-handle"
                onPointerDown={(e) => startTouchLayerDrag(e, idx)}
                onClick={e => e.stopPropagation()}
              >⠿</div>

              {renderLayerPreview(layer, effectLayerPreviewData, spectrumStylePreviewData, threeDEffectPreviewData, resolvePalette)}

              <div className="layer-info">
                <span className="layer-name">
                  {getLayerDisplayName(layer, t, lang, effectLayerPreviewData, spectrumStylePreviewData, threeDEffectPreviewData)}
                </span>
                <span className="layer-meta">{Math.round(resolveLayerOpacity(layer) * 100)}%</span>
              </div>

              <button className="layer-chevron" title={isVisible ? t('hideLayer') : t('showLayer')}
                onClick={(e) => { e.stopPropagation(); onLayerChange(layer.id, { visible: !isVisible }); }}>
                {isVisible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <button className="layer-chevron" title={t('copyLayer')}
                onClick={(e) => { e.stopPropagation(); onLayerCopy(layer); }}>
                <Copy size={13} />
              </button>
              <button className="layer-remove" title={t('removeLayer')}
                onClick={(e) => { e.stopPropagation(); onLayerRemove(layer.id); }}>
                <X size={13} />
              </button>
            </div>
          </div>
        );
      })}
    </SidebarSection>
    {addVisualOpen && (
      <AddVisualLayerModal
        userRole={userRole}
        aiEffectsEnabled={aiEffectsEnabled}
        paletteName="neon"
        layerPaletteIsDefault
        effectLayerPreviewData={effectLayerPreviewData}
        spectrumStylePreviewData={spectrumStylePreviewData}
        threeDEffectPreviewData={threeDEffectPreviewData}
        onSelectEffect={(name) => { markAddPending(); onLayerAdd('effect', name); setAddVisualOpen(false); }}
        onSelectSpectrum={(style) => { markAddPending(); onLayerAdd('spectrum', style); setAddVisualOpen(false); }}
        onSelect3d={(name) => { markAddPending(); onLayerAdd('3d', name); setAddVisualOpen(false); }}
        onSelectSavedEffect={(effect) => { markAddPending(); onSavedAiEffectLayerAdd?.(effect); setAddVisualOpen(false); }}
        onSelectGlobalEffect={(effect) => { markAddPending(); onGlobalAiEffectLayerAdd?.(effect); setAddVisualOpen(false); }}
        onClose={() => setAddVisualOpen(false)}
      />
    )}
    </>
  );
}
