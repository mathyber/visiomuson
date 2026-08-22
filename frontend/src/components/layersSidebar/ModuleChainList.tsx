import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ChevronDown, ChevronRight, GripVertical, Plus, RotateCcw, X,
  Crop as CropIcon, Zap, Box, Move, RotateCw, Sparkles, Droplet, Wand2,
} from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import { Crop as CropForm, Transform as TransformForm, Warp as WarpForm } from '../Transform.js';
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { useT } from '../../i18n/index.js';
import type { Layer, LayerProcessorInstance, LayerProcessorType } from '../../api/client.js';
import { LAYER_PROCESSOR_TYPES } from '../../api/client.js';
import { DEFAULT_LAYER_WARP_DATA } from '@shared/renderUtils.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import AiProcessorPromptSection, { AiProcessorFontSection, AiProcessorParamsSection } from './AiProcessorPromptSection.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import { useAuth } from '../../auth/AuthContext.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };
type OnLayerChange = (id: string, patch: LayerPatch) => void;

interface Props {
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
  /** For the 'aiCustom' processor step's `type: "image"` params — see LayerEditorFrame.tsx's
   * LayerCommonProps doc comment. */
  onUploadImage?: (file: File) => Promise<string>;
}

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

const PROCESSOR_LABEL_KEYS: Record<LayerProcessorType, 'layerCrop' | 'imagePulse' | 'layerWarp' | 'layerTransform' | 'layerMotion' | 'layerPostFx' | 'opacity' | 'layerAiProcessor'> = {
  crop: 'layerCrop',
  pulse: 'imagePulse',
  warp: 'layerWarp',
  transform: 'layerTransform',
  layerMotion: 'layerMotion',
  postFx: 'layerPostFx',
  opacity: 'opacity',
  aiCustom: 'layerAiProcessor',
};

/** Minimum breathing room (px) the add-step menu must keep below the viewport edge to still open
 * downward — a menu that would land flush against the edge flips upward instead, same as one that
 * doesn't fit at all. */
const MENU_EDGE_MARGIN = 12;

/**
 * The fixed post-stack (crop/pulse/warp/transform/layerMotion/postFx/opacity) as an add/remove +
 * drag-reorder chain, FL Studio FX-chain style — only steps the user has actually added show up
 * as slots; the rest live behind "+ Добавить обработку" until added. Reuses each step's existing
 * raw form component (`Crop`/`Warp`/`Transform` from `../Transform.js`, plus the pulse/motion/
 * postFx field groups below) — this component only owns the slot chrome (drag handle, remove,
 * expand/collapse, add menu) and the add/remove/reorder logic against `Layer.processors[]`.
 *
 * "Remove" both flips `enabled: false` (same `LayerProcessorInstance` shape as before) *and*
 * resets the step's configured values back to its defaults (`getResetPatch`, shared with the
 * per-step reset button) — re-adding a previously-removed step starts fresh, not from whatever
 * was last dialed in. Reordering only ever reorders the *enabled* subsequence — disabled entries'
 * position in the underlying array is irrelevant (nothing reads it) and always gets appended
 * after the reordered enabled entries on persist.
 */
export default function ModuleChainList({ activeLayer, onLayerChange, onUploadImage }: Props) {
  const { t } = useT();
  const { user } = useAuth();
  // 'aiCustom' is new/unreviewed — gated behind the same "Experimental features" flag as the
  // batch-pipeline/AI-story tabs (AppPage.tsx) rather than a dedicated flag, since it's the same
  // "not ready for every user yet" bucket. Only hides it from the add menu below — an
  // already-added step (e.g. from testing before the flag existed) keeps rendering normally.
  const aiCustomAllowed = user?.batchPipelineEnabled === true;
  const isShape = resolveGeneratorType(activeLayer) === 'shape';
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
  // The menu stays in normal layout flow even while hidden (opacity/visibility only, not
  // `display:none`), so its real rendered height is always available to measure here — no need
  // to estimate from item count. Flip upward only when there's genuinely more room above than
  // below and the menu wouldn't fit below with at least MENU_EDGE_MARGIN of breathing room —
  // "technically fits with zero px to spare" still counts as not fitting.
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

  // Nothing runs by default — an untouched layer has an empty chain (see resolveProcessorChain.ts).
  const storedInstances = activeLayer.processors ?? [];
  // Shape has its own independent `shapeParams.pulseMode` pulse, baked into `drawShape` itself — it
  // never participates in this generic chain, same exclusion the render engines apply. Filtered here
  // (not just from `availableTypes` below) so a stray 'pulse' entry that predates this exclusion
  // never gets rendered or re-persisted for a shape layer.
  const allInstances = isShape ? storedInstances.filter(inst => inst.type !== 'pulse') : storedInstances;

  const persist = (next: LayerProcessorInstance[]) => {
    onLayerChange(activeLayer.id, { processors: next });
  };

  const activeInstances = allInstances.filter(inst => inst.enabled);
  const availableTypes = (LAYER_PROCESSOR_TYPES as readonly LayerProcessorType[])
    .filter(type => !isShape || type !== 'pulse')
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
    onLayerChange(activeLayer.id, getResetPatch(type));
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
          <ModuleChainSlotHeader
            type={inst.type}
            expanded={expandedType === inst.type}
            onToggleExpand={() => setExpandedType(cur => cur === inst.type ? null : inst.type)}
            onRemove={() => removeStep(inst.type)}
            onReset={getResetHandler(inst.type, activeLayer, onLayerChange)}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragTypeRef.current = inst.type; }}
            onPointerDown={(e) => startPointerDrag(e, inst.type)}
          />
          {expandedType === inst.type && (
            <div className="module-chain-slot-body">
              <StepBody type={inst.type} activeLayer={activeLayer} onLayerChange={onLayerChange} onUploadImage={onUploadImage} />
            </div>
          )}
        </div>
      ))}
    </SidebarSection>
  );
}

// Mirrors MotionStepBody's FieldSlider `defaultValue`s below — kept as one object so a reset
// restores every sub-behaviour (spin/swing/sway/panZoom) to off + its own default at once.
const MOTION_DEFAULTS: LayerPatch = {
  spin: false, spinSpeedDegPerSec: 45,
  swing: false, swingAmplitudeDeg: 15, swingSpeedHz: 0.5,
  sway: false, swayAmplitudeX: 5, swayAmplitudeY: 0, swaySpeedHz: 0.5, swayPhase: 90,
  panZoom: false, panZoomZoomTo: 1.15, panZoomX: 0, panZoomY: 0, panZoomSpeed: 1,
};

/** Default-values patch for a step — shared by the per-step reset button and by "Remove", which
 * resets the step's values on top of disabling it (see the component doc comment). */
function getResetPatch(type: LayerProcessorType): LayerPatch {
  switch (type) {
    case 'crop':
      return { ...CROP_DEFAULTS };
    case 'warp':
      return { warp: { ...DEFAULT_LAYER_WARP_DATA } };
    case 'transform':
      return { transform: { ...DEFAULT_TRANSFORM } };
    case 'pulse':
      return { pulseIntensity: 0.3 };
    case 'layerMotion':
      return { ...MOTION_DEFAULTS };
    case 'postFx':
      return { postFx: { blurPx: 0, brightness: 1, contrast: 1, saturation: 1, hueRotateDeg: 0, grayscale: 0, sepia: 0, invert: 0 } };
    case 'opacity':
      return { opacity: 1 };
    case 'aiCustom':
      return { aiProcessorSource: undefined, aiProcessorPrompt: undefined, aiProcessorParamSchema: {}, aiProcessorParams: {}, aiProcessorFixHistory: undefined };
  }
}

function getResetHandler(type: LayerProcessorType, activeLayer: Layer, onLayerChange: OnLayerChange): () => void {
  return () => onLayerChange(activeLayer.id, getResetPatch(type));
}

function ModuleChainSlotHeader({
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

function StepBody({ type, activeLayer, onLayerChange, onUploadImage }: {
  type: LayerProcessorType;
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
  onUploadImage?: (file: File) => Promise<string>;
}) {
  switch (type) {
    case 'crop':
      return (
        <CropForm
          form={activeLayer}
          onChange={(patch) => onLayerChange(activeLayer.id, { ...patch })}
        />
      );
    case 'pulse':
      return <PulseStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
    case 'warp':
      return (
        <WarpForm
          form={activeLayer.warp}
          onChange={(patch) => onLayerChange(activeLayer.id, { warp: patch })}
        />
      );
    case 'transform':
      return (
        <TransformForm
          form={{ ...DEFAULT_TRANSFORM, ...(activeLayer.transform ?? {}) } as EffectTransform}
          onChange={(patch) => onLayerChange(activeLayer.id, { transform: { ...patch } })}
        />
      );
    case 'layerMotion':
      return <MotionStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
    case 'postFx':
      return <PostFxStepBody activeLayer={activeLayer} onLayerChange={onLayerChange} />;
    case 'opacity':
      return (
        <FieldSlider
          label={'opacity'}
          min={0}
          max={1}
          step={0.05}
          value={activeLayer.opacity}
          onChange={v => onLayerChange(activeLayer.id, { opacity: v })}
          getValueString={v => `${Math.round(v * 100)}%`}
          defaultValue={1}
        />
      );
    case 'aiCustom':
      return (
        <>
          <AiProcessorPromptSection
            layer={activeLayer}
            onChange={(patch) => onLayerChange(activeLayer.id, patch)}
          />
          {aiSourceUsesFont(activeLayer.aiProcessorSource ?? '') && (
            <AiProcessorFontSection
              layer={activeLayer}
              onChange={(patch) => onLayerChange(activeLayer.id, patch)}
            />
          )}
          <AiProcessorParamsSection
            layer={activeLayer}
            onChange={(patch) => onLayerChange(activeLayer.id, patch)}
            onUploadImage={onUploadImage}
          />
        </>
      );
  }
}

function PulseStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
}) {
  return (
    <FieldSlider
      label={'pulseIntensity'}
      min={0}
      max={1}
      step={0.05}
      value={activeLayer.pulseIntensity ?? 0.3}
      onChange={v => onLayerChange(activeLayer.id, { pulseIntensity: v })}
      getValueString={v => `${Math.round(v * 100)}%`}
      defaultValue={0.3}
    />
  );
}

function MotionStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
}) {
  const { t } = useT();
  return (
    <>
      <LabeledToggle
        label={t('layerSpin')}
        checked={!!activeLayer.spin}
        onChange={v => onLayerChange(activeLayer.id, { spin: v })}
      />
      {activeLayer.spin && (
        <FieldSlider
          label={'layerSpinSpeed'}
          min={-360}
          max={360}
          step={1}
          value={activeLayer.spinSpeedDegPerSec ?? 45}
          onChange={v => onLayerChange(activeLayer.id, { spinSpeedDegPerSec: v })}
          getValueString={v => `${Math.round(v)}°/s`}
          defaultValue={45}
        />
      )}
      <LabeledToggle
        label={t('layerSwing')}
        checked={!!activeLayer.swing}
        onChange={v => onLayerChange(activeLayer.id, { swing: v })}
      />
      {activeLayer.swing && (
        <>
          <FieldSlider
            label={'layerSwingAmplitude'}
            min={0}
            max={180}
            step={1}
            value={activeLayer.swingAmplitudeDeg ?? 15}
            onChange={v => onLayerChange(activeLayer.id, { swingAmplitudeDeg: v })}
            getValueString={v => `${Math.round(v)}°`}
            defaultValue={15}
          />
          <FieldSlider
            label={'layerSwingSpeed'}
            min={0.05}
            max={5}
            step={0.05}
            value={activeLayer.swingSpeedHz ?? 0.5}
            onChange={v => onLayerChange(activeLayer.id, { swingSpeedHz: v })}
            getValueString={v => `${v.toFixed(2)} Hz`}
            defaultValue={0.5}
          />
        </>
      )}
      <LabeledToggle
        label={t('layerSway')}
        checked={!!activeLayer.sway}
        onChange={v => onLayerChange(activeLayer.id, { sway: v })}
      />
      {activeLayer.sway && (
        <>
          <FieldSlider
            label={'layerSwayAmplitudeX'}
            min={0}
            max={100}
            step={0.5}
            value={activeLayer.swayAmplitudeX ?? 5}
            onChange={v => onLayerChange(activeLayer.id, { swayAmplitudeX: v })}
            getValueString={v => `${v.toFixed(1)}%`}
            defaultValue={5}
          />
          <FieldSlider
            label={'layerSwayAmplitudeY'}
            min={0}
            max={100}
            step={0.5}
            value={activeLayer.swayAmplitudeY ?? 0}
            onChange={v => onLayerChange(activeLayer.id, { swayAmplitudeY: v })}
            getValueString={v => `${v.toFixed(1)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerSwaySpeed'}
            min={0.05}
            max={5}
            step={0.05}
            value={activeLayer.swaySpeedHz ?? 0.5}
            onChange={v => onLayerChange(activeLayer.id, { swaySpeedHz: v })}
            getValueString={v => `${v.toFixed(2)} Hz`}
            defaultValue={0.5}
          />
          <FieldSlider
            label={'layerSwayPhase'}
            min={0}
            max={360}
            step={1}
            value={activeLayer.swayPhase ?? 90}
            onChange={v => onLayerChange(activeLayer.id, { swayPhase: v })}
            getValueString={v => `${Math.round(v)}°`}
            defaultValue={90}
          />
        </>
      )}
      <LabeledToggle
        label={t('layerPanZoom')}
        checked={!!activeLayer.panZoom}
        onChange={v => onLayerChange(activeLayer.id, { panZoom: v })}
      />
      {activeLayer.panZoom && (
        <>
          <FieldSlider
            label={'layerPanZoomZoomTo'}
            min={1}
            max={2}
            step={0.01}
            value={activeLayer.panZoomZoomTo ?? 1.15}
            onChange={v => onLayerChange(activeLayer.id, { panZoomZoomTo: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={1.15}
          />
          <FieldSlider
            label={'layerPanZoomX'}
            min={-1}
            max={1}
            step={0.05}
            value={activeLayer.panZoomX ?? 0}
            onChange={v => onLayerChange(activeLayer.id, { panZoomX: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerPanZoomY'}
            min={-1}
            max={1}
            step={0.05}
            value={activeLayer.panZoomY ?? 0}
            onChange={v => onLayerChange(activeLayer.id, { panZoomY: v })}
            getValueString={v => `${Math.round(v * 100)}%`}
            defaultValue={0}
          />
          <FieldSlider
            label={'layerPanZoomSpeed'}
            min={0.1}
            max={5}
            step={0.1}
            value={activeLayer.panZoomSpeed ?? 1}
            onChange={v => onLayerChange(activeLayer.id, { panZoomSpeed: v })}
            getValueString={v => `${v.toFixed(1)}×`}
            defaultValue={1}
          />
        </>
      )}
    </>
  );
}

function PostFxStepBody({ activeLayer, onLayerChange }: {
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
}) {
  return (
    <>
      <FieldSlider
        label={'postFxBlur'}
        min={0}
        max={64}
        step={0.5}
        value={activeLayer.postFx?.blurPx ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), blurPx: v } })}
        getValueString={v => `${v.toFixed(1)}px`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxBrightness'}
        min={0}
        max={3}
        step={0.05}
        value={activeLayer.postFx?.brightness ?? 1}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), brightness: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxContrast'}
        min={0}
        max={3}
        step={0.05}
        value={activeLayer.postFx?.contrast ?? 1}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), contrast: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxSaturation'}
        min={0}
        max={3}
        step={0.05}
        value={activeLayer.postFx?.saturation ?? 1}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), saturation: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={1}
      />
      <FieldSlider
        label={'postFxHueRotate'}
        min={-180}
        max={180}
        step={1}
        value={activeLayer.postFx?.hueRotateDeg ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), hueRotateDeg: v } })}
        getValueString={v => `${v.toFixed(0)}°`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxGrayscale'}
        min={0}
        max={1}
        step={0.01}
        value={activeLayer.postFx?.grayscale ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), grayscale: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxSepia'}
        min={0}
        max={1}
        step={0.01}
        value={activeLayer.postFx?.sepia ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), sepia: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
      <FieldSlider
        label={'postFxInvert'}
        min={0}
        max={1}
        step={0.01}
        value={activeLayer.postFx?.invert ?? 0}
        onChange={v => onLayerChange(activeLayer.id, { postFx: { ...(activeLayer.postFx ?? {}), invert: v } })}
        getValueString={v => `${(v * 100).toFixed(0)}%`}
        defaultValue={0}
      />
    </>
  );
}
