import { useState } from 'react';
import { Captions, Copy, Dices, Eye, EyeOff, ImagePlus, Layers, Pentagon, Sparkle, Type, Wand2, X } from 'lucide-react';
import type { GlobalAiEffect, Layer, SavedAiEffect } from '../../api/client.js';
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
import { getLayerDisplayName, renderLayerPreview } from './layerPresentation.js';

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
        {timelineMode && (
          <button className="sb-reset-btn btn-icon" title={t('addSubtitleLayer')} onClick={() => { markAddPending(); onLayerAdd('subtitles'); }}>
            <IconWithPlus icon={<Captions size={13} />} />
          </button>
        )}
        <button className="sb-reset-btn btn-icon" title={t('addShapeLayer')} onClick={() => { markAddPending(); onLayerAdd('shape'); }}>
          <IconWithPlus icon={<Pentagon size={13} />} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('addLayerTemplate')} onClick={onLayerTemplateAdd}>
          <IconWithPlus icon={<Layers size={13} />} />
        </button>
        <button className="sb-reset-btn btn-icon" title={t('randomizeLayers')} onClick={onLayersRandomize}>
          <Dices size={13} />
        </button>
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
                <span className="layer-meta">{Math.round(layer.opacity * 100)}%</span>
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
