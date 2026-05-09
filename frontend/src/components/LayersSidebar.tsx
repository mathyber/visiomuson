import { memo, useRef, useState, useCallback, useEffect } from 'react';
import { getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import type { Layer } from '../api/client.js';
import {
  EFFECT_REGISTRY,
  effectNames,
} from '@shared/effects/registry.js';
import {
  SPECTRUM_REGISTRY,
  spectrumStyles,
} from '@shared/spectrum/registry.js';
import type { Bias, EffectLayerPreviewData } from './Sidebar.js';
import LayersListSection from './layersSidebar/LayersListSection.js';
import { type LayerCommonProps } from './layersSidebar/LayerEditorFrame.js';
import TextLayerPanel from './layersSidebar/TextLayerPanel.js';
import ImageLayerPanel from './layersSidebar/ImageLayerPanel.js';
import ShapeLayerPanel from './layersSidebar/ShapeLayerPanel.js';
import EffectLayerPanel from './layersSidebar/EffectLayerPanel.js';
import SpectrumLayerPanel from './layersSidebar/SpectrumLayerPanel.js';
import { getLayerDisplayName, getLayerTypeLabel } from './layersSidebar/layerPresentation.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };

const SPLIT_KEY = 'layers-split-percent';
const DEFAULT_SHAPE_SIZE = 200;

export type { Bias, EffectLayerPreviewData };

const effectLayerPreviewData: EffectLayerPreviewData = Object.fromEntries(
  effectNames.map(n => [n, {
    label: EFFECT_REGISTRY[n].label,
    icon: EFFECT_REGISTRY[n].icon,
    audioBias: EFFECT_REGISTRY[n].audioBias,
    adminOnly: EFFECT_REGISTRY[n].adminOnly,
  }]),
) as EffectLayerPreviewData;

const spectrumStylePreviewData: SpectrumStylePreviewData = Object.fromEntries(
  spectrumStyles.map(n => [n, {
    label: SPECTRUM_REGISTRY[n].label,
    icon: SPECTRUM_REGISTRY[n].icon,
    audioBias: SPECTRUM_REGISTRY[n].audioBias,
  }]),
) as SpectrumStylePreviewData;

interface Props {
  layers: Layer[];
  globalSensitivity: number;
  globalSmoothing: number;
  projectLocked?: boolean;
  userRole?: 'user' | 'admin';
  activeLayerId?: string | null;
  onLayerSelect?: (id: string) => void;
  onLayerAdd: (type: 'effect' | 'spectrum' | 'image' | 'text' | 'shape') => void;
  onLayerTemplateAdd: () => void;
  onLayerRemove: (id: string) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onImageUpload: (layerId: string, file: File, originalName: string) => Promise<void>;
}

function LayersSidebar({
  layers, globalSensitivity, globalSmoothing, projectLocked = false, userRole = 'user', activeLayerId, onLayerSelect,
  onLayerAdd, onLayerTemplateAdd, onLayerRemove, onLayerCopy, onLayerChange, onLayerReorder,
  onImageUpload,
}: Props) {
  const { t, lang } = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const dragIdxRef = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [shapeAspectLocks, setShapeAspectLocks] = useState<Record<string, boolean>>({});
  const addPendingRef = useRef(false);
  const [splitPercent, setSplitPercent] = useState<number>(() => {
    const stored = localStorage.getItem(SPLIT_KEY);
    return stored ? Math.max(15, Math.min(85, parseFloat(stored))) : 50;
  });

  const handleDividerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;

    e.currentTarget.setPointerCapture?.(e.pointerId);

    const onPointerMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const pct = Math.max(15, Math.min(85, ((ev.clientY - rect.top) / rect.height) * 100));
      setSplitPercent(pct);
    };

    const onPointerUp = () => {
      setSplitPercent(pct => {
        localStorage.setItem(SPLIT_KEY, String(pct));
        return pct;
      });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, []);

  useEffect(() => {
    if (addPendingRef.current && layers.length > 0) {
      onLayerSelect?.(layers[layers.length - 1].id);
      addPendingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.length]);

  const reversedLayers = [...layers].reverse();
  const activeLayer = layers.find(l => l.id === activeLayerId) ?? null;
  const shapeAspectLocked = activeLayer ? (shapeAspectLocks[activeLayer.id] ?? true) : true;

  const handleShapeSizeChange = (dimension: 'width' | 'height', rawValue: number) => {
    if (!activeLayer || activeLayer.layerType !== 'shape') return;
    const nextValue = Math.max(1, Math.min(5000, Math.round(rawValue)));
    const currentWidth = activeLayer.shapeGeometry?.width ?? DEFAULT_SHAPE_SIZE;
    const currentHeight = activeLayer.shapeGeometry?.height ?? DEFAULT_SHAPE_SIZE;
    const nextGeometry: NonNullable<Layer['shapeGeometry']> = { ...(activeLayer.shapeGeometry ?? {}) };

    if (dimension === 'width') nextGeometry.width = nextValue;
    else nextGeometry.height = nextValue;

    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      if (dimension === 'width') {
        const ratio = currentHeight / Math.max(1, currentWidth);
        nextGeometry.height = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      } else {
        const ratio = currentWidth / Math.max(1, currentHeight);
        nextGeometry.width = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      }
    }

    onLayerChange(activeLayer.id, { shapeGeometry: nextGeometry });
  };

  const handleShapeSizeReset = (dimension: 'width' | 'height') => {
    if (!activeLayer || activeLayer.layerType !== 'shape') return;
    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      onLayerChange(activeLayer.id, {
        shapeGeometry: {
          ...(activeLayer.shapeGeometry ?? {}),
          width: DEFAULT_SHAPE_SIZE,
          height: DEFAULT_SHAPE_SIZE,
        },
      });
      return;
    }
    onLayerChange(activeLayer.id, {
      shapeGeometry: {
        ...(activeLayer.shapeGeometry ?? {}),
        [dimension]: DEFAULT_SHAPE_SIZE,
      },
    });
  };

  const commonProps: LayerCommonProps | null = activeLayer ? {
    activeLayer,
    globalSensitivity,
    globalSmoothing,
    onLayerChange,
  } : null;

  return (
    <div
      id="right-sidebar"
      ref={containerRef}
      className={projectLocked ? 'project-lock-disabled' : undefined}
      aria-disabled={projectLocked}
      onMouseDown={e => e.stopPropagation()}
    >
      <div className="scroll-pane scroll-pane--top" style={{ height: `${splitPercent}%` }}>
        <LayersListSection
          layers={layers}
          reversedLayers={reversedLayers}
          activeLayerId={activeLayerId}
          dragOverIdx={dragOverIdx}
          lang={lang}
          t={t}
          effectLayerPreviewData={effectLayerPreviewData}
          spectrumStylePreviewData={spectrumStylePreviewData}
          resolvePalette={(layer) => layer.palette === 'custom' && layer.customPalette?.length
            ? layer.customPalette
            : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))}
          onLayerAdd={onLayerAdd}
          onLayerTemplateAdd={onLayerTemplateAdd}
          onLayerSelect={onLayerSelect}
          onLayerChange={onLayerChange}
          onLayerCopy={onLayerCopy}
          onLayerRemove={onLayerRemove}
          onLayerReorder={onLayerReorder}
          dragIdxRef={dragIdxRef}
          setDragOverIdx={setDragOverIdx}
          markAddPending={() => { addPendingRef.current = true; }}
        />
      </div>
      <div className="layers-divider" onPointerDown={handleDividerPointerDown} />

      <div className="scroll-pane scroll-pane--bottom">
        <div className="layers-bottom-header">
          {activeLayer && (
            <span className="layers-bottom-type">{getLayerTypeLabel(activeLayer, t)}</span>
          )}
          <span className="sb-label">
            {activeLayer ? getLayerDisplayName(activeLayer, t, lang, effectLayerPreviewData, spectrumStylePreviewData, 24) : '—'}
          </span>
        </div>
        {activeLayer ? (
          {
            text: <TextLayerPanel activeLayer={activeLayer} commonProps={commonProps!} onLayerChange={onLayerChange} />,
            image: <ImageLayerPanel activeLayer={activeLayer} commonProps={commonProps!} onLayerChange={onLayerChange} onImageUpload={onImageUpload} />,
            shape: (
              <ShapeLayerPanel
                activeLayer={activeLayer}
                commonProps={commonProps!}
                shapeAspectLocked={shapeAspectLocked}
                onToggleShapeAspectLock={(checked) => setShapeAspectLocks(prev => ({ ...prev, [activeLayer.id]: checked }))}
                onShapeSizeChange={handleShapeSizeChange}
                onShapeSizeReset={handleShapeSizeReset}
                onLayerChange={onLayerChange}
              />
            ),
            effect: <EffectLayerPanel activeLayer={activeLayer} userRole={userRole} commonProps={commonProps!} effectLayerPreviewData={effectLayerPreviewData} onLayerChange={onLayerChange} />,
            spectrum: <SpectrumLayerPanel activeLayer={activeLayer} userRole={userRole} commonProps={commonProps!} spectrumStylePreviewData={spectrumStylePreviewData} onLayerChange={onLayerChange} />,
          }[(activeLayer.layerType ?? 'effect') as 'text' | 'image' | 'shape' | 'effect' | 'spectrum']
        ) : (
          <div className="layers-empty-state">{t('selectLayerToEdit')}</div>
        )}
      </div>
    </div>
  );
}

export default memo(LayersSidebar);

