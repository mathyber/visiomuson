import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ChevronDown, ChevronRight, GripVertical, Plus, RotateCcw, X,
  Crop as CropIcon, Zap, Box, Move, RotateCw, Sparkles, Droplet, Wand2,
} from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import { Crop as CropForm, Transform as TransformForm, Warp as WarpForm } from '../Transform.js';
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { useT, type TranslationKey } from '../../i18n/index.js';
import type { Layer, LayerProcessorInstance, LayerProcessorType } from '../../api/client.js';
import { LAYER_PROCESSOR_TYPES } from '../../api/client.js';
import { DEFAULT_LAYER_WARP_DATA } from '@shared/renderUtils.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import { getBuiltinProcessorDefaults, isBuiltinProcessorKind, BUILTIN_PROCESSOR_REGISTRY } from '@shared/modules/processors/builtinRegistry.js';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';
import AiProcessorPromptSection, { AiProcessorFontSection, AiProcessorParamsSection } from './AiProcessorPromptSection.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import { useAuth } from '../../auth/AuthContext.js';
import AddProcessorLibraryModal, { type ProcessorLibraryPick } from '../AddProcessorLibraryModal.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';

type LayerPatch = Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> };
type OnLayerChange = (id: string, patch: LayerPatch) => void;

interface Props {
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
  /** For the 'aiCustom' plugin instance's `type: "image"` params — see LayerEditorFrame.tsx's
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
};

const PROCESSOR_LABEL_KEYS: Record<LayerProcessorType, 'layerCrop' | 'imagePulse' | 'layerWarp' | 'layerTransform' | 'layerMotion' | 'layerPostFx' | 'opacity'> = {
  crop: 'layerCrop',
  pulse: 'imagePulse',
  warp: 'layerWarp',
  transform: 'layerTransform',
  layerMotion: 'layerMotion',
  postFx: 'layerPostFx',
  opacity: 'opacity',
};

/** Minimum breathing room (px) the add-step menu must keep below the viewport edge to still open
 * downward — a menu that would land flush against the edge flips upward instead, same as one that
 * doesn't fit at all. */
const MENU_EDGE_MARGIN = 12;

/** Icon/label for one chain slot — the 7 fixed steps read the static tables above; a `'plugin'`
 * instance resolves its display from `builtinRegistry.ts` (hand-written kinds, an emoji icon) or a
 * fixed AI icon/label for `kind: 'aiCustom'`. Returns a Lucide component OR a plain emoji string
 * for `icon` — `ModuleChainSlotHeader` renders whichever it got. */
function resolveInstanceDisplay(
  inst: LayerProcessorInstance,
  t: (key: TranslationKey) => string,
  lang: 'en' | 'ru',
): { icon: ComponentType<{ size?: number }> | string; label: string } {
  if (inst.type !== 'plugin') {
    return { icon: PROCESSOR_ICONS[inst.type], label: t(PROCESSOR_LABEL_KEYS[inst.type]) };
  }
  if (inst.kind === 'aiCustom') {
    return { icon: Wand2, label: t('layerAiProcessor') };
  }
  if (isBuiltinProcessorKind(inst.kind)) {
    const def = BUILTIN_PROCESSOR_REGISTRY[inst.kind];
    return { icon: def.icon, label: def.label[lang] };
  }
  return { icon: Wand2, label: inst.kind };
}

/**
 * The fixed post-stack (crop/pulse/warp/transform/layerMotion/postFx/opacity) plus any number of
 * repeatable "plugin" processor instances (built-in hand-written kinds or `kind: 'aiCustom'`), as
 * an add/remove + drag-reorder chain, FL Studio FX-chain style — only steps the user has actually
 * added show up as slots; the rest live behind "+ Добавить обработку" until added. Reuses each
 * fixed step's existing raw form component (`Crop`/`Warp`/`Transform` from `../Transform.js`, plus
 * the pulse/motion/postFx field groups below) — this component only owns the slot chrome (drag
 * handle, remove, expand/collapse, add menu) and the add/remove/reorder logic against
 * `Layer.processors[]`.
 *
 * Rows are keyed by `inst.id` (not `inst.type`): the 7 fixed steps still have `id === type` (only
 * one of each ever exists), but a 'plugin' instance's `id` is its own real identity — several can
 * coexist, even of the same `kind`. "Remove" on a fixed step flips `enabled: false` *and* resets
 * its configured values to defaults (`getResetPatch`, shared with the per-step reset button) — a
 * plugin instance has no such shared default state to reset to, so its "remove" is a hard delete
 * from `processors[]` instead (re-adding via "Прочее…" just creates a fresh instance). Reordering
 * only ever reorders the *enabled* subsequence — disabled entries' position in the underlying array
 * is irrelevant (nothing reads it) and always gets appended after the reordered enabled entries on
 * persist.
 */
export default function ModuleChainList({ activeLayer, onLayerChange, onUploadImage }: Props) {
  const { t, lang } = useT();
  const { user } = useAuth();
  const userRole = user?.role;
  // 'Прочее…' (both built-ins and AI) is new/unreviewed — gated behind the same "Experimental
  // features" flag as the batch-pipeline/AI-story tabs (AppPage.tsx) rather than a dedicated flag,
  // since it's the same "not ready for every user yet" bucket. Only hides the add-menu entry — an
  // already-added plugin instance (e.g. from testing before the flag existed) keeps rendering
  // normally.
  const pluginAllowed = user?.batchPipelineEnabled === true;
  const isShape = resolveGeneratorType(activeLayer) === 'shape';
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  // "Прочее…" add-menu entry — opens the built-in/saved/global processor library instead of
  // directly enabling a step, see AddProcessorLibraryModal.tsx.
  const [libraryOpen, setLibraryOpen] = useState(false);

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
    setExpandedId(type);
    setAddOpen(false);
  };

  /** "Прочее…" picker's onSelect — always appends a brand-new plugin instance (never overwrites
   * an existing one): a built-in kind gets its schema defaults, an 'aiCustom' pick gets the saved/
   * global item's code/schema/font flattened into `params` (see AiProcessorPromptSection.tsx's
   * `Props.params` doc comment for the `__`-prefixed reserved bookkeeping keys). */
  const applyLibraryPick = (pick: ProcessorLibraryPick) => {
    const id = crypto.randomUUID();
    const inst: LayerProcessorInstance = pick.source === 'builtin'
      ? { id, type: 'plugin', kind: pick.kind, enabled: true, params: getBuiltinProcessorDefaults(pick.kind) }
      : {
        id, type: 'plugin', kind: 'aiCustom', enabled: true,
        params: {
          source: pick.processor.code,
          paramSchema: pick.processor.paramSchema,
          font: pick.processor.font,
          __prompt: 'prompt' in pick.processor ? pick.processor.prompt : '',
          ...Object.fromEntries(Object.entries(pick.processor.paramSchema).map(([key, def]) => [key, def.default])),
        },
      };
    persist([...allInstances, inst]);
    setExpandedId(id);
    setLibraryOpen(false);
  };

  /** Merges a params patch into one plugin instance (by id) and writes the whole chain back —
   * the plugin-instance counterpart of the fixed steps' direct `onLayerChange(activeLayer.id, {..})`
   * calls, since a plugin instance's state lives in its own embedded `params`, not a flat `Layer`
   * field `onLayerChange` could target directly. */
  const patchInstanceParams = (instanceId: string, paramsPatch: Record<string, unknown>) => {
    persist(allInstances.map(inst =>
      inst.type === 'plugin' && inst.id === instanceId
        ? { ...inst, params: { ...inst.params, ...paramsPatch } }
        : inst,
    ));
  };

  const removeInstance = (inst: LayerProcessorInstance) => {
    if (inst.type === 'plugin') {
      persist(allInstances.filter(i => i.id !== inst.id));
    } else {
      setStepEnabled(inst.type, false, false);
      onLayerChange(activeLayer.id, getResetPatch(inst.type));
    }
    if (expandedId === inst.id) setExpandedId(null);
  };

  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const activeIds = activeInstances.map(inst => inst.id);
    const fromIdx = activeIds.indexOf(fromId);
    const toIdx = activeIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextActiveIds = [...activeIds];
    const [moved] = nextActiveIds.splice(fromIdx, 1);
    nextActiveIds.splice(toIdx, 0, moved);
    const reordered = nextActiveIds.map(id => allInstances.find(inst => inst.id === id)!);
    const disabled = allInstances.filter(inst => !inst.enabled);
    persist([...reordered, ...disabled]);
  };

  const startPointerDrag = (e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragIdRef.current = id;
    let currentOverId = id;
    setDragOverId(id);

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const el = target?.closest<HTMLElement>('[data-processor-id]');
      if (!el?.dataset.processorId) return;
      currentOverId = el.dataset.processorId;
      setDragOverId(currentOverId);
    };
    const onPointerUp = () => {
      if (dragIdRef.current !== null && currentOverId !== dragIdRef.current) {
        reorder(dragIdRef.current, currentOverId);
      }
      dragIdRef.current = null;
      setDragOverId(null);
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
      <SidebarSection
        title={t('layerProcessorChain')}
        actions={(availableTypes.length > 0 || pluginAllowed) && (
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
              {pluginAllowed && (
                <button
                  className="topbar-dropdown-item-load"
                  onClick={() => { setLibraryOpen(true); setAddOpen(false); }}
                >
                  <Wand2 size={14} />
                  <span className="topbar-dropdown-item-name">{t('moduleChainOther')}</span>
                </button>
              )}
            </div>
          </div>
        )}
      >
        {activeInstances.length === 0 && (
          <div className="module-chain-empty">{t('moduleChainEmpty')}</div>
        )}
        {activeInstances.map((inst) => {
          const { icon, label } = resolveInstanceDisplay(inst, t, lang);
          return (
            <div
              key={inst.id}
              data-processor-id={inst.id}
              className={`module-chain-slot${dragOverId === inst.id ? ' module-chain-drag-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOverId(inst.id); }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdRef.current) reorder(dragIdRef.current, inst.id);
                dragIdRef.current = null;
                setDragOverId(null);
              }}
              onDragEnd={() => { dragIdRef.current = null; setDragOverId(null); }}
            >
              <ModuleChainSlotHeader
                icon={icon}
                label={label}
                expanded={expandedId === inst.id}
                onToggleExpand={() => setExpandedId(cur => cur === inst.id ? null : inst.id)}
                onRemove={() => removeInstance(inst)}
                onReset={inst.type === 'plugin' ? undefined : getResetHandler(inst.type, activeLayer, onLayerChange)}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdRef.current = inst.id; }}
                onPointerDown={(e) => startPointerDrag(e, inst.id)}
              />
              {expandedId === inst.id && (
                <div className="module-chain-slot-body">
                  <StepBody
                    inst={inst}
                    activeLayer={activeLayer}
                    onLayerChange={onLayerChange}
                    onUploadImage={onUploadImage}
                    userRole={userRole}
                    onPatchInstance={patchInstanceParams}
                  />
                </div>
              )}
            </div>
          );
        })}
      </SidebarSection>

      {libraryOpen && (
        <AddProcessorLibraryModal
          aiEffectsEnabled={user?.aiEffectsEnabled === true}
          onSelect={applyLibraryPick}
          onClose={() => setLibraryOpen(false)}
        />
      )}
    </>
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

/** Default-values patch for a fixed step — shared by the per-step reset button and by "Remove",
 * which resets the step's values on top of disabling it (see the component doc comment). Plugin
 * instances have no equivalent (see `removeInstance` — they're hard-deleted instead). */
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
  }
}

function getResetHandler(type: LayerProcessorType, activeLayer: Layer, onLayerChange: OnLayerChange): () => void {
  return () => onLayerChange(activeLayer.id, getResetPatch(type));
}

function ModuleChainSlotHeader({
  icon, label, expanded, onToggleExpand, onRemove, onReset, onDragStart, onPointerDown,
}: {
  icon: ComponentType<{ size?: number }> | string;
  label: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onRemove: () => void;
  /** Undefined hides the reset button — plugin instances have no shared default state to reset to. */
  onReset?: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const { t } = useT();
  const Icon = typeof icon === 'string' ? null : icon;
  const emoji = typeof icon === 'string' ? icon : null;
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
      {Icon ? <Icon size={14} /> : <span className="module-chain-slot-emoji">{emoji}</span>}
      <span className="module-chain-slot-name">{label}</span>
      {onReset && (
        <button className="module-chain-slot-reset" title={t('resetTransform')} onClick={(e) => { e.stopPropagation(); onReset(); }}>
          <RotateCcw size={12} />
        </button>
      )}
      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      <button className="module-chain-slot-remove" title={t('moduleChainRemove')} onClick={(e) => { e.stopPropagation(); onRemove(); }}>
        <X size={14} />
      </button>
    </div>
  );
}

function StepBody({ inst, activeLayer, onLayerChange, onUploadImage, userRole, onPatchInstance }: {
  inst: LayerProcessorInstance;
  activeLayer: Layer;
  onLayerChange: OnLayerChange;
  onUploadImage?: (file: File) => Promise<string>;
  userRole?: 'user' | 'admin';
  onPatchInstance: (instanceId: string, paramsPatch: Record<string, unknown>) => void;
}) {
  const { t, lang } = useT();
  switch (inst.type) {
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
    case 'plugin': {
      const onChange = (patch: Record<string, unknown>) => onPatchInstance(inst.id, patch);
      if (inst.kind === 'aiCustom') {
        return (
          <>
            <AiProcessorPromptSection instanceId={inst.id} params={inst.params} userRole={userRole} onChange={onChange} />
            {aiSourceUsesFont(typeof inst.params.source === 'string' ? inst.params.source : '') && (
              <AiProcessorFontSection instanceId={inst.id} params={inst.params} onChange={onChange} />
            )}
            <AiProcessorParamsSection instanceId={inst.id} params={inst.params} onChange={onChange} onUploadImage={onUploadImage} />
          </>
        );
      }
      if (isBuiltinProcessorKind(inst.kind)) {
        const def = BUILTIN_PROCESSOR_REGISTRY[inst.kind];
        return (
          <SchemaParamsPanel
            title={def.label[lang]}
            schema={def.params}
            current={{ ...getBuiltinProcessorDefaults(inst.kind), ...inst.params }}
            onChange={onChange}
            resetTitle={t('resetTransform')}
          />
        );
      }
      return null;
    }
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
