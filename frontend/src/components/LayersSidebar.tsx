import { memo, useRef, useState, useCallback, useEffect } from 'react';
import { getPalette, DEFAULT_PALETTE } from '../visualizer/palettes.js';
import { useT } from '../i18n/index.js';
import type { EffectTransform } from '../visualizer/transform.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import type { GlobalAiEffect, Layer, SavedAiEffect } from '../api/client.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import {
  EFFECT_REGISTRY,
  effectNames,
  type EffectName,
} from '@shared/effects/registry.js';
import {
  SPECTRUM_REGISTRY,
  spectrumStyles,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import {
  THREE_D_REGISTRY,
  threeDEffectNames,
  type ThreeDEffectName,
} from '../visualizer/threeDEffects/registry.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import type { Bias, EffectLayerPreviewData } from './Sidebar.js';
import type { ThreeDEffectPreviewData } from './threeDPreviewData.js';
import LayersListSection from './layersSidebar/LayersListSection.js';
import { type LayerCommonProps } from './layersSidebar/LayerEditorFrame.js';
import TextLayerPanel from './layersSidebar/TextLayerPanel.js';
import SubtitleLayerPanel from './layersSidebar/SubtitleLayerPanel.js';
import ImageLayerPanel from './layersSidebar/ImageLayerPanel.js';
import ShapeLayerPanel from './layersSidebar/ShapeLayerPanel.js';
import EffectLayerPanel from './layersSidebar/EffectLayerPanel.js';
import AiEffectLayerPanel from './layersSidebar/AiEffectLayerPanel.js';
import SpectrumLayerPanel from './layersSidebar/SpectrumLayerPanel.js';
import ThreeDLayerPanel from './layersSidebar/ThreeDLayerPanel.js';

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

const threeDEffectPreviewData: ThreeDEffectPreviewData = Object.fromEntries(
  threeDEffectNames.map(n => [n, {
    label: THREE_D_REGISTRY[n].label,
    icon: THREE_D_REGISTRY[n].icon,
    audioBias: THREE_D_REGISTRY[n].audioBias,
  }]),
) as ThreeDEffectPreviewData;

interface Props {
  layers: Layer[];
  globalSensitivity: number;
  globalSmoothing: number;
  crossingDetectors: import('@shared/audioDefaults.js').CrossingConfig[];
  projectLocked?: boolean;
  userRole?: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  /** Guests see the "+ AI effect" button too (not hidden), but locked with an explanatory tooltip
   * instead of actually functional — see LayersListSection.tsx. */
  isGuest?: boolean;
  /** Reads a runtime problem (e.g. a sandboxed AI effect that failed) straight from the live
   * preview engine — see VisualizerEngine.getEffectRuntimeIssue's doc comment for why this can't
   * be pushed down as a normal prop. */
  getAiEffectRuntimeIssue?: (layerId: string, effectName: string) => RuntimeIssue | null;
  activeLayerId?: string | null;
  onLayerSelect?: (id: string) => void;
  timelineMode: boolean;
  duration: number;
  onLayerAdd: (type: 'effect' | 'spectrum' | 'image' | 'text' | 'shape' | 'subtitles' | '3d', variant?: EffectName | SpectrumStyle | ThreeDEffectName) => void;
  /** Adds a new layer from the personal AI-effects library (CLAUDE.md) — a dedicated callback
   * rather than folding into onLayerAdd's variant param, since a saved effect carries a full
   * code+schema payload, not just a static registry name. */
  onSavedAiEffectLayerAdd?: (effect: SavedAiEffect) => void;
  /** Same, for an admin-curated global effect (CLAUDE.md) — visible/addable by every user. */
  onGlobalAiEffectLayerAdd?: (effect: GlobalAiEffect) => void;
  /** Adds the admin-only hand-written "own code" layer (customCode.ts) — offered in the "+"
   * menu only, and only to admins. */
  onCustomCodeLayerAdd?: () => void;
  onLayersRandomize: () => void;
  onLayerTemplateAdd: () => void;
  onLayerRemove: (id: string) => void;
  onLayerCopy: (layer: Layer) => void;
  onLayerChange: (id: string, patch: LayerPatch) => void;
  onLayerReorder: (from: number, to: number) => void;
  onImageUpload: (layerId: string, file: File, originalName: string, isAnimatedGif: boolean) => Promise<void>;
  /** For AI-effect `type: "image"` params (SchemaParamsPanel.tsx via AiEffectLayerPanel.tsx) —
   * unlike onImageUpload above, there's no fixed `imageParams` slot to write into, so this just
   * returns the resulting URL for the caller to store under whatever param key it declared. */
  onUploadAiEffectImage?: (file: File) => Promise<string>;
}

function LayersSidebar({
  layers, globalSensitivity, globalSmoothing, crossingDetectors, projectLocked = false, userRole = 'user', aiEffectsEnabled = false, isGuest = false, getAiEffectRuntimeIssue, activeLayerId, onLayerSelect,
  timelineMode, duration,
  onLayerAdd, onSavedAiEffectLayerAdd, onGlobalAiEffectLayerAdd, onCustomCodeLayerAdd, onLayersRandomize, onLayerTemplateAdd, onLayerRemove, onLayerCopy, onLayerChange, onLayerReorder,
  onImageUpload, onUploadAiEffectImage,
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
    if (!activeLayer || resolveGeneratorType(activeLayer) !== 'shape') return;
    const nextValue = Math.max(1, Math.min(5000, Math.round(rawValue)));
    const currentWidth = (activeLayer.shapeParams?.width as number | undefined) ?? DEFAULT_SHAPE_SIZE;
    const currentHeight = (activeLayer.shapeParams?.height as number | undefined) ?? DEFAULT_SHAPE_SIZE;
    const nextParams: Record<string, unknown> = { ...(activeLayer.shapeParams ?? {}) };

    if (dimension === 'width') nextParams.width = nextValue;
    else nextParams.height = nextValue;

    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      if (dimension === 'width') {
        const ratio = currentHeight / Math.max(1, currentWidth);
        nextParams.height = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      } else {
        const ratio = currentWidth / Math.max(1, currentHeight);
        nextParams.width = Math.max(1, Math.min(5000, Math.round(nextValue * ratio)));
      }
    }

    onLayerChange(activeLayer.id, { shapeParams: nextParams });
  };

  const handleShapeSizeReset = (dimension: 'width' | 'height') => {
    if (!activeLayer || resolveGeneratorType(activeLayer) !== 'shape') return;
    if (activeLayer.shapeKind !== 'line' && shapeAspectLocked) {
      onLayerChange(activeLayer.id, {
        shapeParams: {
          ...(activeLayer.shapeParams ?? {}),
          width: DEFAULT_SHAPE_SIZE,
          height: DEFAULT_SHAPE_SIZE,
        },
      });
      return;
    }
    onLayerChange(activeLayer.id, {
      shapeParams: {
        ...(activeLayer.shapeParams ?? {}),
        [dimension]: DEFAULT_SHAPE_SIZE,
      },
    });
  };

  const commonProps: LayerCommonProps | null = activeLayer ? {
    activeLayer,
    globalSensitivity,
    globalSmoothing,
    crossingDetectors,
    onLayerChange,
    effectLayerPreviewData,
    spectrumStylePreviewData,
    threeDEffectPreviewData,
    onUploadImage: onUploadAiEffectImage,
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
          userRole={userRole}
          aiEffectsEnabled={aiEffectsEnabled}
          isGuest={isGuest}
          effectLayerPreviewData={effectLayerPreviewData}
          spectrumStylePreviewData={spectrumStylePreviewData}
          threeDEffectPreviewData={threeDEffectPreviewData}
          resolvePalette={(layer) => layer.palette === 'custom' && layer.customPalette?.length
            ? layer.customPalette
            : getPalette(layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE))}
          timelineMode={timelineMode}
          onLayerAdd={onLayerAdd}
          onSavedAiEffectLayerAdd={onSavedAiEffectLayerAdd}
          onGlobalAiEffectLayerAdd={onGlobalAiEffectLayerAdd}
          onCustomCodeLayerAdd={onCustomCodeLayerAdd}
          onLayersRandomize={onLayersRandomize}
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
        {activeLayer ? (
          {
            text: <TextLayerPanel activeLayer={activeLayer} commonProps={commonProps!} onLayerChange={onLayerChange} />,
            subtitles: <SubtitleLayerPanel activeLayer={activeLayer} commonProps={commonProps!} duration={duration} timelineMode={timelineMode} onLayerChange={onLayerChange} />,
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
            effect: activeLayer.effect === 'aicustom'
              ? <AiEffectLayerPanel activeLayer={activeLayer} userRole={userRole} getAiEffectRuntimeIssue={getAiEffectRuntimeIssue} commonProps={commonProps!} onLayerChange={onLayerChange} onUploadImage={onUploadAiEffectImage} />
              : <EffectLayerPanel activeLayer={activeLayer} userRole={userRole} aiEffectsEnabled={aiEffectsEnabled} commonProps={commonProps!} effectLayerPreviewData={effectLayerPreviewData} onLayerChange={onLayerChange} />,
            spectrum: <SpectrumLayerPanel activeLayer={activeLayer} userRole={userRole} aiEffectsEnabled={aiEffectsEnabled} commonProps={commonProps!} spectrumStylePreviewData={spectrumStylePreviewData} onLayerChange={onLayerChange} />,
            '3d': (
              <ThreeDLayerPanel
                activeLayer={activeLayer}
                userRole={userRole}
                aiEffectsEnabled={aiEffectsEnabled}
                commonProps={commonProps!}
                threeDEffectPreviewData={threeDEffectPreviewData}
                onLayerChange={onLayerChange}
              />
            ),
          }[resolveGeneratorType(activeLayer)]
        ) : (
          <div className="layers-empty-state">{t('selectLayerToEdit')}</div>
        )}
      </div>
    </div>
  );
}

export default memo(LayersSidebar);

