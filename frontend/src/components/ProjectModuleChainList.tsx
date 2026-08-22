import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ChevronDown, ChevronRight, GripVertical, Plus, RotateCcw, X,
  Crop as CropIcon, Zap, Box, Move, RotateCw, Sparkles, Droplet, Wand2,
} from 'lucide-react';
import SidebarSection from './SidebarSection.js';
import { Crop as CropForm, Transform as TransformForm, Warp as WarpForm } from './Transform.js';
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import { useT } from '../i18n/index.js';
import type { LayerProcessorInstance, LayerProcessorType, ProcessorChainFields } from '../api/client.js';
import { LAYER_PROCESSOR_TYPES } from '../api/client.js';
import { DEFAULT_LAYER_WARP_DATA } from '../visualizer/shared/renderUtils.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import LabeledToggle from './LabeledToggle.js';
import { FieldSlider } from './FieldSlider.js';
import AiProcessorPromptSection, { AiProcessorFontSection, AiProcessorParamsSection } from './layersSidebar/AiProcessorPromptSection.js';
import { aiSourceUsesFont } from '../visualizer/shared/effects/aiSandbox/hostCtxBridge.js';
import { GLOBAL_AI_PROCESSOR_KEY } from '../visualizer/shared/modules/processors/perLayerAiProcessor.js';
import { useAuth } from '../auth/AuthContext.js';

type OnProcessingChange = (patch: Partial<ProcessorChainFields>) => void;

interface Props {
  transform: EffectTransform;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
  /** For the 'aiCustom' processor step's `type: "image"` params — see ModuleChainList.tsx's
   * matching prop doc comment. */
  onUploadImage?: (file: File) => Promise<string>;
}

// `opacity` is deliberately absent from `availableTypes` below (no per-layer buffer to fade at
// project scope) and so never actually reachable through this component, but still needs an entry
// here/in getResetHandler/StepBody to satisfy `Record<LayerProcessorType, ...>`/switch
// exhaustiveness against the shared, wider union type. `aiCustom` runs a single scene-wide
// instance (see the engines' global-chain 'aiCustom' case and `GLOBAL_AI_PROCESSOR_KEY`) and is
// gated behind the same "Experimental features" flag as the per-layer chain's own aiCustom step
// (see `aiCustomAllowed` below) rather than excluded outright.
const PROCESSOR_ICONS: Record<LayerProcessorType, ComponentType<{ size?: number }>> = {
  crop: CropIcon,
  pulse: Zap,
  warp: Box,
  transform: Move,
  layerMotion: RotateCw,
  postFx: Sparkles,
  opacity: Droplet,
  aiCustom: Wand2,
};

const PROCESSOR_LABEL_KEYS: Record<LayerProcessorType, 'projectCrop' | 'imagePulse' | 'layerWarp' | 'projectTransform' | 'layerMotion' | 'layerPostFx' | 'opacity' | 'layerAiProcessor'> = {
  crop: 'projectCrop',
  pulse: 'imagePulse',
  warp: 'layerWarp',
  transform: 'projectTransform',
  layerMotion: 'layerMotion',
  postFx: 'layerPostFx',
  opacity: 'opacity',
  aiCustom: 'layerAiProcessor',
};

/** Same breathing-room rule as the per-layer chain's add menu — see ModuleChainList.tsx. */
const MENU_EDGE_MARGIN = 12;

/**
 * Project-level twin of `layersSidebar/ModuleChainList.tsx` — the exact same add/remove +
 * drag-reorder FX-chain mechanic, applied to the whole composited scene instead of a single
 * layer. Reuses the same `Crop`/`Warp`/`Transform` raw form components and the same
 * `.module-chain-*` CSS classes; only the data source differs: `processing: ProcessorChainFields`
 * / `onProcessingChange` instead of a `Layer`/`onLayerChange(id, patch)`. The "Transform" step is
 * the one exception — it reads/writes the pre-existing `transform`/`onTransformChange` props
 * rather than `processing`, since `ProcessorChainFields` deliberately excludes `transform`
 * (both `Layer` and `ProjectSettings` already have their own pre-existing field for it).
 */
export default function ProjectModuleChainList({ transform, onTransformChange, processing, onProcessingChange, onUploadImage }: Props) {
  const { t } = useT();
  const { user } = useAuth();
  // Same "Experimental features" gate as the per-layer chain's own aiCustom step (ModuleChainList.tsx)
  // — only hides it from the add menu below; an already-added step keeps rendering normally.
  const aiCustomAllowed = user?.batchPipelineEnabled === true;
  const [expandedType, setExpandedType] = useState<LayerProcessorType | null>(null);
  const dragTypeRef = useRef<LayerProcessorType | null>(null);
  const [dragOverType, setDragOverType] = useState<LayerProcessorType | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addDirection, setAddDirection] = useState<'down' | 'up'>('down');
  const addWrapRef = useRef<HTMLDivElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const addEnterTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addLeaveTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useClickOutside(addWrapRef, addOpen, () => setAddOpen(false));
  useEffect(() => () => {
    if (addEnterTRef.current) clearTimeout(addEnterTRef.current);
    if (addLeaveTRef.current) clearTimeout(addLeaveTRef.current);
  }, []);
  const openAddMenu = () => {
    const wrapEl = addWrapRef.current, menuEl = addMenuRef.current;
    if (wrapEl && menuEl) {
      const wrapRect = wrapEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - wrapRect.bottom;
      const spaceAbove = wrapRect.top;
      const fitsBelow = spaceBelow >= menuEl.offsetHeight + MENU_EDGE_MARGIN;
      setAddDirection(!fitsBelow && spaceAbove > spaceBelow ? 'up' : 'down');
    }
    setAddOpen(true);
  };
  const onAddAreaEnter = () => {
    if (addLeaveTRef.current) { clearTimeout(addLeaveTRef.current); addLeaveTRef.current = null; }
    addEnterTRef.current = setTimeout(openAddMenu, 48);
  };
  const onAddAreaLeave = () => {
    if (addEnterTRef.current) { clearTimeout(addEnterTRef.current); addEnterTRef.current = null; }
    addLeaveTRef.current = setTimeout(() => setAddOpen(false), 180);
  };

  // Nothing runs by default — an untouched project has an empty chain (see resolveProcessorChain.ts).
  const allInstances = processing.processors ?? [];

  const persist = (next: LayerProcessorInstance[]) => {
    onProcessingChange({ processors: next });
  };

  const activeInstances = allInstances.filter(inst => inst.enabled);
  const availableTypes = (LAYER_PROCESSOR_TYPES as readonly LayerProcessorType[])
    .filter(type => type !== 'opacity')
    .filter(type => aiCustomAllowed || type !== 'aiCustom')
    .filter(type => !activeInstances.some(inst => inst.type === type));

  const setStepEnabled = (type: LayerProcessorType, enabled: boolean, moveToEnd: boolean) => {
    const existing = allInstances.find(inst => inst.type === type);
    const next = existing
      ? (moveToEnd
        ? [...allInstances.filter(inst => inst.type !== type), { ...existing, enabled }]
        : allInstances.map(inst => inst.type === type ? { ...inst, enabled } : inst))
      : [...allInstances, { id: type, type, enabled }];
    persist(next);
  };

  const addStep = (type: LayerProcessorType) => {
    setStepEnabled(type, true, true);
    setExpandedType(type);
    setAddOpen(false);
  };

  const removeStep = (type: LayerProcessorType) => {
    setStepEnabled(type, false, false);
    getResetHandler(type, onTransformChange, onProcessingChange)();
    if (expandedType === type) setExpandedType(null);
  };

  const reorder = (fromType: LayerProcessorType, toType: LayerProcessorType) => {
    if (fromType === toType) return;
    const activeTypes = activeInstances.map(inst => inst.type);
    const fromIdx = activeTypes.indexOf(fromType);
    const toIdx = activeTypes.indexOf(toType);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextActiveTypes = [...activeTypes];
    const [moved] = nextActiveTypes.splice(fromIdx, 1);
    nextActiveTypes.splice(toIdx, 0, moved);
    const reordered = nextActiveTypes.map(type => allInstances.find(inst => inst.type === type)!);
    const disabled = allInstances.filter(inst => !inst.enabled);
    persist([...reordered, ...disabled]);
  };

  const startPointerDrag = (e: React.PointerEvent<HTMLDivElement>, type: LayerProcessorType) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragTypeRef.current = type;
    let currentOverType = type;
    setDragOverType(type);

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const el = target?.closest<HTMLElement>('[data-processor-type]');
      if (!el) return;
      const nextType = el.dataset.processorType as LayerProcessorType;
      currentOverType = nextType;
      setDragOverType(nextType);
    };
    const onPointerUp = () => {
      if (dragTypeRef.current !== null && currentOverType !== dragTypeRef.current) {
        reorder(dragTypeRef.current, currentOverType);
      }
      dragTypeRef.current = null;
      setDragOverType(null);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  return (
    <SidebarSection
      title={t('layerProcessorChain')}
      actions={availableTypes.length > 0 && (
        <div
          className="module-chain-add-wrap"
          ref={addWrapRef}
          onMouseEnter={onAddAreaEnter}
          onMouseLeave={onAddAreaLeave}
        >
          <button type="button" className="sb-reset-btn btn-icon" title={t('moduleChainAdd')} onClick={() => addOpen ? setAddOpen(false) : openAddMenu()}>
            <Plus size={13} />
          </button>
          <div
            ref={addMenuRef}
            className={`topbar-dropdown module-chain-add-menu module-chain-add-menu--${addDirection}${addOpen ? ' is-open' : ''}`}
          >
            {availableTypes.map((type) => {
              const Icon = PROCESSOR_ICONS[type];
              return (
                <button key={type} className="topbar-dropdown-item-load" onClick={() => addStep(type)}>
                  <Icon size={14} />
                  <span className="topbar-dropdown-item-name">{t(PROCESSOR_LABEL_KEYS[type])}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    >
      {activeInstances.length === 0 && (
        <div className="module-chain-empty">{t('moduleChainEmpty')}</div>
      )}
      {activeInstances.map((inst) => (
        <div
          key={inst.type}
          data-processor-type={inst.type}
          className={`module-chain-slot${dragOverType === inst.type ? ' module-chain-drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOverType(inst.type); }}
          onDrop={(e) => {
            e.preventDefault();
            if (dragTypeRef.current) reorder(dragTypeRef.current, inst.type);
            dragTypeRef.current = null;
            setDragOverType(null);
          }}
          onDragEnd={() => { dragTypeRef.current = null; setDragOverType(null); }}
        >
          <ProjectModuleChainSlotHeader
            type={inst.type}
            expanded={expandedType === inst.type}
            onToggleExpand={() => setExpandedType(cur => cur === inst.type ? null : inst.type)}
            onRemove={() => removeStep(inst.type)}
            onReset={getResetHandler(inst.type, onTransformChange, onProcessingChange)}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragTypeRef.current = inst.type; }}
            onPointerDown={(e) => startPointerDrag(e, inst.type)}
          />
          {expandedType === inst.type && (
            <div className="module-chain-slot-body">
              <StepBody type={inst.type} transform={transform} onTransformChange={onTransformChange} processing={processing} onProcessingChange={onProcessingChange} onUploadImage={onUploadImage} />
            </div>
          )}
        </div>
      ))}
    </SidebarSection>
  );
}

// Mirrors ModuleChainList.tsx's MOTION_DEFAULTS — kept as one object so a reset restores every
// sub-behaviour (spin/swing/sway/panZoom) to off + its own default at once.
const MOTION_DEFAULTS: Partial<ProcessorChainFields> = {
  spin: false, spinSpeedDegPerSec: 45,
  swing: false, swingAmplitudeDeg: 15, swingSpeedHz: 0.5,
  sway: false, swayAmplitudeX: 5, swayAmplitudeY: 0, swaySpeedHz: 0.5, swayPhase: 90,
  panZoom: false, panZoomZoomTo: 1.15, panZoomX: 0, panZoomY: 0, panZoomSpeed: 1,
};

function getResetHandler(
  type: LayerProcessorType,
  onTransformChange: (patch: Partial<EffectTransform>) => void,
  onProcessingChange: OnProcessingChange,
): () => void {
  switch (type) {
    case 'crop':
      return () => onProcessingChange({ ...CROP_DEFAULTS });
    case 'warp':
      return () => onProcessingChange({ warp: { ...DEFAULT_LAYER_WARP_DATA } });
    case 'transform':
      return () => onTransformChange({ ...DEFAULT_TRANSFORM });
    case 'pulse':
      return () => onProcessingChange({ pulseIntensity: 0.3 });
    case 'layerMotion':
      return () => onProcessingChange({ ...MOTION_DEFAULTS });
    case 'postFx':
      return () => onProcessingChange({ postFx: { blurPx: 0, brightness: 1, contrast: 1, saturation: 1, hueRotateDeg: 0, grayscale: 0, sepia: 0, invert: 0 } });
    case 'aiCustom':
      return () => onProcessingChange({
        aiProcessorSource: undefined,
        aiProcessorPrompt: undefined,
        aiProcessorParamSchema: {},
        aiProcessorParams: {},
        aiProcessorFixHistory: undefined,
      });
    case 'opacity':
      return () => {}; // unreachable — excluded from availableTypes, see PROCESSOR_ICONS comment
  }
}

function ProjectModuleChainSlotHeader({
  type, expanded, onToggleExpand, onRemove, onReset, onDragStart, onPointerDown,
}: {
  type: LayerProcessorType;
  expanded: boolean;
  onToggleExpand: () => void;
  onRemove: () => void;
  onReset: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const { t } = useT();
  const Icon = PROCESSOR_ICONS[type];
  return (
    <div
      className="module-chain-slot-row"
      draggable
      onDragStart={onDragStart}
      onClick={onToggleExpand}
    >
      <div
        className="module-chain-drag-handle"
        onPointerDown={onPointerDown}
        onClick={(e) => e.stopPropagation()}
      >
        <GripVertical size={14} />
      </div>
      <Icon size={14} />
      <span className="module-chain-slot-name">{t(PROCESSOR_LABEL_KEYS[type])}</span>
      <button className="module-chain-slot-reset" title={t('resetTransform')} onClick={(e) => { e.stopPropagation(); onReset(); }}>
        <RotateCcw size={12} />
      </button>
      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      <button className="module-chain-slot-remove" title={t('moduleChainRemove')} onClick={(e) => { e.stopPropagation(); onRemove(); }}>
        <X size={14} />
      </button>
    </div>
  );
}

function StepBody({ type, transform, onTransformChange, processing, onProcessingChange, onUploadImage }: {
  type: LayerProcessorType;
  transform: EffectTransform;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  switch (type) {
    case 'crop':
      return (
        <CropForm
          form={processing}
          onChange={(patch) => onProcessingChange({ ...patch })}
        />
      );
    case 'pulse':
      return <PulseStepBody processing={processing} onProcessingChange={onProcessingChange} />;
    case 'warp':
      return (
        <WarpForm
          form={processing.warp}
          onChange={(patch) => onProcessingChange({ warp: patch })}
        />
      );
    case 'transform':
      return (
        <TransformForm
          form={transform}
          onChange={onTransformChange}
        />
      );
    case 'layerMotion':
      return <MotionStepBody processing={processing} onProcessingChange={onProcessingChange} />;
    case 'postFx':
      return <PostFxStepBody processing={processing} onProcessingChange={onProcessingChange} />;
    case 'aiCustom':
      return <AiCustomStepBody processing={processing} onProcessingChange={onProcessingChange} onUploadImage={onUploadImage} />;
    case 'opacity':
      return null; // unreachable — excluded from availableTypes, see PROCESSOR_ICONS comment
  }
}

/**
 * Project-scope twin of `ModuleChainList.tsx`'s own `case 'aiCustom'` body — same three sections
 * (prompt/fix chat, optional font picker, generated param schema), just driven by a
 * `ProcessorChainFields` host tagged with the reserved `GLOBAL_AI_PROCESSOR_KEY` pseudo-id instead
 * of a real `Layer` (see `AiProcessorPromptSection.tsx`'s `AiProcessorHost` doc comment).
 */
function AiCustomStepBody({ processing, onProcessingChange, onUploadImage }: {
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  const host = {
    id: GLOBAL_AI_PROCESSOR_KEY,
    aiProcessorSource: processing.aiProcessorSource,
    aiProcessorPrompt: processing.aiProcessorPrompt,
    aiProcessorParamSchema: processing.aiProcessorParamSchema,
    aiProcessorParams: processing.aiProcessorParams,
    aiProcessorFont: processing.aiProcessorFont,
    aiProcessorFixHistory: processing.aiProcessorFixHistory,
    aiProcessorFixHadImage: processing.aiProcessorFixHadImage,
    aiProcessorPromptHadImage: processing.aiProcessorPromptHadImage,
  };
  return (
    <>
      <AiProcessorPromptSection layer={host} onChange={onProcessingChange} />
      {aiSourceUsesFont(processing.aiProcessorSource ?? '') && (
        <AiProcessorFontSection layer={host} onChange={onProcessingChange} />
      )}
      <AiProcessorParamsSection layer={host} onChange={onProcessingChange} onUploadImage={onUploadImage} />
    </>
  );
}

function PulseStepBody({ processing, onProcessingChange }: {
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
}) {
  return (
    <FieldSlider
      label={'pulseIntensity'}
      min={0}
      max={1}
      step={0.05}
      value={processing.pulseIntensity ?? 0.3}
      onChange={v => onProcessingChange({ pulseIntensity: v })}
      getValueString={v => `${Math.round(v * 100)}%`}
      defaultValue={0.3}
    />
  );
}

function MotionStepBody({ processing, onProcessingChange }: {
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
}) {
  const { t } = useT();
  return (
    <>
      <LabeledToggle
        label={t('layerSpin')}
        checked={!!processing.spin}
        onChange={v => onProcessingChange({ spin: v })}
      />
      {processing.spin && (
        <FieldSlider
          label={'layerSpinSpeed'}
          min={-360}
          max={360}
          step={1}
          value={processing.spinSpeedDegPerSec ?? 45}
          onChange={v => onProcessingChange({ spinSpeedDegPerSec: v })}
          getValueString={v => `${Math.round(v)}°/s`}
          defaultValue={45}
        />
      )}
      <LabeledToggle
        label={t('layerSwing')}
        checked={!!processing.swing}
        onChange={v => onProcessingChange({ swing: v })}
      />
      {processing.swing && (
        <>
          <FieldSlider
            label={'layerSwingAmplitude'}
            min={0}
            max={180}
            step={1}
            value={processing.swingAmplitudeDeg ?? 15}
            onChange={v => onProcessingChange({ swingAmplitudeDeg: v })}
            getValueString={v => `${Math.round(v)}°`}
            defaultValue={15}
          />
          <FieldSlider
            label={'layerSwingSpeed'}
            min={0.05}
            max={5}
            step={0.05}
            value={processing.swingSpeedHz ?? 0.5}
            onChange={v => onProcessingChange({ swingSpeedHz: v })}
            getValueString={v => `${v.toFixed(2)} Hz`}
            defaultValue={0.5}
          />
        </>
      )}
      <LabeledToggle
        label={t('layerSway')}
        checked={!!processing.sway}
        onChange={v => onProcessingChange({ sway: v })}
      />
      {processing.sway && (
        <>
          <FieldSlider
            label={'layerSwayAmplitudeX'}
            min={0}
            max={100}
            step={0.5}
            value={processing.swayAmplitudeX ?? 5}
            onChange={v => onProcessingChange({ swayAmplitudeX: v })}
            getValueString={v => `${v.toFixed(1)}%`}
            defaultValue={5}
          />
          <FieldSlider
            label={'layerSwayAmplitudeY'}
            min={0}
            max={100}
            step={0.5}
            value={processing.swayAmplitudeY ?? 0}
            onChange={v => onProcessingChange({ swayAmplitudeY: v })}
            getValueString={v => `${v.toFixed(1)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerSwaySpeed'}
            min={0.05}
            max={5}
            step={0.05}
            value={processing.swaySpeedHz ?? 0.5}
            onChange={v => onProcessingChange({ swaySpeedHz: v })}
            getValueString={v => `${v.toFixed(2)} Hz`}
            defaultValue={0.5}
          />
          <FieldSlider
            label={'layerSwayPhase'}
            min={0}
            max={360}
            step={1}
            value={processing.swayPhase ?? 90}
            onChange={v => onProcessingChange({ swayPhase: v })}
            getValueString={v => `${Math.round(v)}°`}
            defaultValue={90}
          />
        </>
      )}
      <LabeledToggle
        label={t('layerPanZoom')}
        checked={!!processing.panZoom}
        onChange={v => onProcessingChange({ panZoom: v })}
      />
      {processing.panZoom && (
        <>
          <FieldSlider
            label={'layerPanZoomZoomTo'}
            min={1}
            max={2}
            step={0.01}
            value={processing.panZoomZoomTo ?? 1.15}
            onChange={v => onProcessingChange({ panZoomZoomTo: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={1.15}
          />
          <FieldSlider
            label={'layerPanZoomX'}
            min={-1}
            max={1}
            step={0.05}
            value={processing.panZoomX ?? 0}
            onChange={v => onProcessingChange({ panZoomX: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerPanZoomY'}
            min={-1}
            max={1}
            step={0.05}
            value={processing.panZoomY ?? 0}
            onChange={v => onProcessingChange({ panZoomY: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerPanZoomSpeed'}
            min={0.1}
            max={5}
            step={0.1}
            value={processing.panZoomSpeed ?? 1}
            onChange={v => onProcessingChange({ panZoomSpeed: v })}
            getValueString={v => `${v.toFixed(1)}×`}
            defaultValue={1}
          />
        </>
      )}
    </>
  );
}

function PostFxStepBody({ processing, onProcessingChange }: {
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
}) {
  return (
    <>
      <FieldSlider
        label={'postFxBlur'}
        min={0}
        max={64}
        step={0.5}
        value={processing.postFx?.blurPx ?? 0}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), blurPx: v } })}
        getValueString={v => `${v.toFixed(1)}px`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxBrightness'}
        min={0}
        max={3}
        step={0.05}
        value={processing.postFx?.brightness ?? 1}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), brightness: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxContrast'}
        min={0}
        max={3}
        step={0.05}
        value={processing.postFx?.contrast ?? 1}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), contrast: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxSaturation'}
        min={0}
        max={3}
        step={0.05}
        value={processing.postFx?.saturation ?? 1}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), saturation: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxHueRotate'}
        min={-180}
        max={180}
        step={1}
        value={processing.postFx?.hueRotateDeg ?? 0}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), hueRotateDeg: v } })}
        getValueString={v => `${v.toFixed(0)}°`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxGrayscale'}
        min={0}
        max={1}
        step={0.01}
        value={processing.postFx?.grayscale ?? 0}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), grayscale: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxSepia'}
        min={0}
        max={1}
        step={0.01}
        value={processing.postFx?.sepia ?? 0}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), sepia: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxInvert'}
        min={0}
        max={1}
        step={0.01}
        value={processing.postFx?.invert ?? 0}
        onChange={v => onProcessingChange({ postFx: { ...(processing.postFx ?? {}), invert: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
    </>
  );
}
