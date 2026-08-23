import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ChevronDown, ChevronRight, GripVertical, Plus, RotateCcw, X, Eye, EyeOff, LayoutGrid,
  Crop as CropIcon, Zap, Box, Move, RotateCw, Sparkles, Droplet, Wand2, Waves, Tv2, Aperture,
  SplitSquareHorizontal, Grid3x3, MonitorPlay, Layers, CircleDot, Repeat2, Film, Flower2, SwatchBook, ZoomIn,
  Lightbulb, Flashlight,
} from 'lucide-react';
import SidebarSection from './SidebarSection.js';
import { Crop as CropForm, Transform as TransformForm, Warp as WarpForm } from './Transform.js';
import { CROP_DEFAULTS, DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import type { Layer, LayerProcessorInstance, LayerProcessorType, ProcessorChainFields } from '../api/client.js';
import { LAYER_PROCESSOR_TYPES } from '../api/client.js';
import { DEFAULT_LAYER_WARP_DATA } from '../visualizer/shared/renderUtils.js';
import { getBuiltinProcessorDefaults, isBuiltinProcessorKind, BUILTIN_PROCESSOR_REGISTRY, type BuiltinProcessorKind } from '../visualizer/shared/modules/processors/builtinRegistry.js';
import { collectOrderedUniqueLayerColors } from '../layerColorRemap.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import LabeledToggle from './LabeledToggle.js';
import { FieldSlider } from './FieldSlider.js';
import AiProcessorPromptSection, { AiProcessorFontSection, AiProcessorParamsSection } from './layersSidebar/AiProcessorPromptSection.js';
import ProcessorPaletteSection from './layersSidebar/ProcessorPaletteSection.js';
import { aiSourceUsesFont, aiSourceUsesPalette } from '../visualizer/shared/effects/aiSandbox/hostCtxBridge.js';
import { useAuth } from '../auth/AuthContext.js';
import AddProcessorLibraryModal, { type ProcessorLibraryPick } from './AddProcessorLibraryModal.js';
import SchemaParamsPanel from './SchemaParamsPanel.js';

type OnProcessingChange = (patch: Partial<ProcessorChainFields>) => void;

interface Props {
  transform: EffectTransform;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
  /** For the 'aiCustom' plugin instance's `type: "image"` params — see ModuleChainList.tsx's
   * matching prop doc comment. */
  onUploadImage?: (file: File) => Promise<string>;
  /** Every layer in the project — only used to tell whether the project has any color-bearing
   * layer at all, for `ProcessorPaletteSection`'s `ambientPaletteEmpty` (see its doc comment). */
  layers: Layer[];
}

// `opacity` is deliberately absent from `availableTypes` below (no per-layer buffer to fade at
// project scope) and so never actually reachable through this component, but still needs an entry
// here/in getResetHandler/StepBody to satisfy `Record<LayerProcessorType, ...>`/switch
// exhaustiveness against the shared, wider union type.
const PROCESSOR_ICONS: Record<LayerProcessorType, ComponentType<{ size?: number }>> = {
  crop: CropIcon,
  pulse: Zap,
  warp: Box,
  transform: Move,
  layerMotion: RotateCw,
  postFx: Sparkles,
  opacity: Droplet,
};

const PROCESSOR_LABEL_KEYS: Record<LayerProcessorType, 'projectCrop' | 'imagePulse' | 'layerWarp' | 'projectTransform' | 'layerMotion' | 'layerPostFx' | 'opacity'> = {
  crop: 'projectCrop',
  pulse: 'imagePulse',
  warp: 'layerWarp',
  transform: 'projectTransform',
  layerMotion: 'layerMotion',
  postFx: 'layerPostFx',
  opacity: 'opacity',
};

/** Same breathing-room rule as the per-layer chain's add menu — see ModuleChainList.tsx. */
const MENU_EDGE_MARGIN = 12;

/** Real Lucide icons for the built-in kinds — see ModuleChainList.tsx's matching constant for why
 * this frontend-only map exists instead of an icon field on `builtinRegistry.ts` itself. */
const BUILTIN_PROCESSOR_ICONS: Record<BuiltinProcessorKind, ComponentType<{ size?: number }>> = {
  glitch: Waves,
  vhs: Tv2,
  vignette: Aperture,
  chromaticAberration: SplitSquareHorizontal,
  pixelate: Grid3x3,
  crt: MonitorPlay,
  posterize: Layers,
  halftone: CircleDot,
  echoTrail: Repeat2,
  filmGrain: Film,
  kaleidoscope: Flower2,
  neonEdge: Lightbulb,
  duotone: SwatchBook,
  zoomBlast: ZoomIn,
  strobe: Flashlight,
};

/** Icon/label for one chain slot — see ModuleChainList.tsx's matching function for the full
 * rationale (built-in kinds from `builtinRegistry.ts`, a fixed AI icon/label for `kind: 'aiCustom'`,
 * preferring a library-picked item's own saved `params.__name` once set). */
function resolveInstanceDisplay(
  inst: LayerProcessorInstance,
  t: (key: TranslationKey) => string,
  lang: 'en' | 'ru',
): { icon: ComponentType<{ size?: number }>; label: string } {
  if (inst.type !== 'plugin') {
    return { icon: PROCESSOR_ICONS[inst.type], label: t(PROCESSOR_LABEL_KEYS[inst.type]) };
  }
  if (inst.kind === 'aiCustom') {
    const savedName = typeof inst.params.__name === 'string' ? inst.params.__name : '';
    return { icon: Wand2, label: savedName || t('layerAiProcessor') };
  }
  if (isBuiltinProcessorKind(inst.kind)) {
    const def = BUILTIN_PROCESSOR_REGISTRY[inst.kind];
    return { icon: BUILTIN_PROCESSOR_ICONS[inst.kind], label: def.label[lang] };
  }
  return { icon: Wand2, label: inst.kind };
}

/**
 * Project-level twin of `layersSidebar/ModuleChainList.tsx` — the exact same add/remove +
 * drag-reorder FX-chain mechanic (fixed steps + repeatable plugin instances alike), applied to the
 * whole composited scene instead of a single layer. Reuses the same `Crop`/`Warp`/`Transform` raw
 * form components and the same `.module-chain-*` CSS classes; only the data source differs:
 * `processing: ProcessorChainFields` / `onProcessingChange` instead of a `Layer`/
 * `onLayerChange(id, patch)`. The "Transform" step is the one exception — it reads/writes the
 * pre-existing `transform`/`onTransformChange` props rather than `processing`, since
 * `ProcessorChainFields` deliberately excludes `transform` (both `Layer` and `ProjectSettings`
 * already have their own pre-existing field for it). A `type: 'plugin'` instance's own `params` is
 * fully self-contained either way (see `PluginProcessorInstance`), so this component and the
 * per-layer one drive `AiProcessorPromptSection`/built-in `SchemaParamsPanel` identically — no more
 * project-vs-layer bridging (yesterday's `AiProcessorHost`/`GLOBAL_AI_PROCESSOR_KEY`) needed.
 */
export default function ProjectModuleChainList({ transform, onTransformChange, processing, onProcessingChange, onUploadImage, layers }: Props) {
  const { t, lang } = useT();
  const { user } = useAuth();
  const userRole = user?.role;
  const isGuest = !user;
  // Whether the project has any color-bearing layer at all right now — see
  // `ProcessorPaletteSection`'s `ambientPaletteEmpty` doc comment.
  const ambientPaletteEmpty = collectOrderedUniqueLayerColors(layers).length === 0;
  // Same (aiEffectsEnabled || isGuest) gate as the per-layer chain's own "ИИ-обработка" entry
  // (ModuleChainList.tsx) — built-ins need no account so "Прочее…" is always offered; only
  // creating a brand-new AI processing from scratch needs one.
  const aiEffectsEnabled = user?.aiEffectsEnabled === true;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  // "Прочее…" add-menu entry — opens the built-in/saved/global processor library instead of
  // directly enabling a step, see AddProcessorLibraryModal.tsx / ModuleChainList.tsx's matching state.
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  // Same "pinned by a real click, not just hovering" mechanism as ModuleChainList.tsx's matching
  // state — see that file's doc comment.
  const [addPinned, setAddPinned] = useState(false);
  const [addDirection, setAddDirection] = useState<'down' | 'up'>('down');
  const addWrapRef = useRef<HTMLDivElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const addEnterTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addLeaveTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeAddMenu = () => { setAddOpen(false); setAddPinned(false); };
  useClickOutside(addWrapRef, addOpen, closeAddMenu);
  useEffect(() => () => {
    if (addEnterTRef.current) clearTimeout(addEnterTRef.current);
    if (addLeaveTRef.current) clearTimeout(addLeaveTRef.current);
  }, []);
  const openAddMenu = (pinned: boolean) => {
    const wrapEl = addWrapRef.current, menuEl = addMenuRef.current;
    if (wrapEl && menuEl) {
      const wrapRect = wrapEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - wrapRect.bottom;
      const spaceAbove = wrapRect.top;
      const fitsBelow = spaceBelow >= menuEl.offsetHeight + MENU_EDGE_MARGIN;
      setAddDirection(!fitsBelow && spaceAbove > spaceBelow ? 'up' : 'down');
    }
    setAddOpen(true);
    if (pinned) setAddPinned(true);
  };
  const onAddAreaEnter = () => {
    if (addLeaveTRef.current) { clearTimeout(addLeaveTRef.current); addLeaveTRef.current = null; }
    addEnterTRef.current = setTimeout(() => openAddMenu(false), 48);
  };
  const onAddAreaLeave = () => {
    if (addEnterTRef.current) { clearTimeout(addEnterTRef.current); addEnterTRef.current = null; }
    if (addPinned) return; // opened (or confirmed) by a click — stays open until explicitly closed
    addLeaveTRef.current = setTimeout(() => setAddOpen(false), 180);
  };

  // Nothing runs by default — an untouched project has an empty chain (see resolveProcessorChain.ts).
  const allInstances = processing.processors ?? [];

  const persist = (next: LayerProcessorInstance[]) => {
    onProcessingChange({ processors: next });
  };

  // Plugin instances always stay in the visible list regardless of `enabled` — see
  // ModuleChainList.tsx's matching comment.
  const visibleInstances = allInstances.filter(inst => inst.type === 'plugin' || inst.enabled);
  const availableTypes = (LAYER_PROCESSOR_TYPES as readonly LayerProcessorType[])
    .filter(type => type !== 'opacity')
    .filter(type => !visibleInstances.some(inst => inst.type === type));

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
    closeAddMenu();
  };

  /** The add-menu's dedicated "ИИ-обработка" entry — see ModuleChainList.tsx's matching
   * `addBlankAiInstance` for the full rationale (the only way left to start a genuinely new AI
   * processing from scratch, now that `aiCustom` isn't a fixed add-menu type of its own). */
  const addBlankAiInstance = () => {
    const id = crypto.randomUUID();
    persist([...allInstances, { id, type: 'plugin', kind: 'aiCustom', enabled: true, params: {} }]);
    setExpandedId(id);
    closeAddMenu();
  };

  /** "Прочее…" picker's onSelect — see ModuleChainList.tsx's matching `applyLibraryPick` for the
   * full rationale (always appends a brand-new plugin instance, never overwrites; `__name`/
   * `__savedProcessorId`/`__globalProcessorId` mark it "finished" and give it a real display name). */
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
          useCustomPalette: pick.processor.useCustomPalette,
          customPalette: pick.processor.customPalette,
          __name: pick.processor.name,
          __prompt: 'prompt' in pick.processor ? pick.processor.prompt : '',
          __savedProcessorId: 'prompt' in pick.processor ? pick.processor.id : undefined,
          __globalProcessorId: 'prompt' in pick.processor ? undefined : pick.processor.id,
          ...Object.fromEntries(Object.entries(pick.processor.paramSchema).map(([key, def]) => [key, def.default])),
        },
      };
    persist([...allInstances, inst]);
    setExpandedId(id);
    setLibraryOpen(false);
  };

  /** Merges a params patch into one plugin instance (by id) — see ModuleChainList.tsx's matching
   * `patchInstanceParams` for the full rationale. */
  const patchInstanceParams = (instanceId: string, paramsPatch: Record<string, unknown>) => {
    persist(allInstances.map(inst =>
      inst.type === 'plugin' && inst.id === instanceId
        ? { ...inst, params: { ...inst.params, ...paramsPatch } }
        : inst,
    ));
  };

  /** Eye toggle for a plugin instance — see ModuleChainList.tsx's matching `toggleInstanceEnabled`
   * for the full rationale (bypasses in place instead of removing). */
  const toggleInstanceEnabled = (id: string) => {
    persist(allInstances.map(inst => inst.id === id ? { ...inst, enabled: !inst.enabled } : inst));
  };

  const removeInstance = (inst: LayerProcessorInstance) => {
    if (inst.type === 'plugin') {
      persist(allInstances.filter(i => i.id !== inst.id));
    } else {
      setStepEnabled(inst.type, false, false);
      getResetHandler(inst.type, onTransformChange, onProcessingChange)();
    }
    if (expandedId === inst.id) setExpandedId(null);
  };

  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const visibleIds = visibleInstances.map(inst => inst.id);
    const fromIdx = visibleIds.indexOf(fromId);
    const toIdx = visibleIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const nextVisibleIds = [...visibleIds];
    const [moved] = nextVisibleIds.splice(fromIdx, 1);
    nextVisibleIds.splice(toIdx, 0, moved);
    const reordered = nextVisibleIds.map(id => allInstances.find(inst => inst.id === id)!);
    const hiddenFixed = allInstances.filter(inst => inst.type !== 'plugin' && !inst.enabled);
    persist([...reordered, ...hiddenFixed]);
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
        actions={(
          <div
            className="module-chain-add-wrap"
            ref={addWrapRef}
            onMouseEnter={onAddAreaEnter}
            onMouseLeave={onAddAreaLeave}
          >
            <button
              type="button"
              className="sb-reset-btn btn-icon"
              title={t('moduleChainAdd')}
              onClick={() => (addOpen && addPinned ? closeAddMenu() : openAddMenu(true))}
            >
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
              {(aiEffectsEnabled || isGuest) && (
                <button
                  className={`topbar-dropdown-item-load module-chain-add-ai-item${isGuest ? ' module-chain-add-ai-item--locked' : ''}`}
                  title={isGuest ? `${t('moduleChainAddAiProcessor')} — ${t('addAiEffectLayerGuestLocked')}` : undefined}
                  onClick={() => { if (isGuest) return; addBlankAiInstance(); }}
                >
                  <Wand2 size={14} />
                  <span className="topbar-dropdown-item-name">{t('moduleChainAddAiProcessor')}</span>
                </button>
              )}
              <button
                className="topbar-dropdown-item-load"
                onClick={() => { setLibraryOpen(true); closeAddMenu(); }}
              >
                <LayoutGrid size={14} />
                <span className="topbar-dropdown-item-name">{t('moduleChainOther')}</span>
              </button>
            </div>
          </div>
        )}
      >
        {visibleInstances.length === 0 && (
          <div className="module-chain-empty">{t('moduleChainEmpty')}</div>
        )}
        {visibleInstances.map((inst) => {
          const { icon, label } = resolveInstanceDisplay(inst, t, lang);
          const disabled = inst.type === 'plugin' && !inst.enabled;
          return (
            <div
              key={inst.id}
              data-processor-id={inst.id}
              className={`module-chain-slot${dragOverId === inst.id ? ' module-chain-drag-over' : ''}${disabled ? ' module-chain-slot--disabled' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOverId(inst.id); }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdRef.current) reorder(dragIdRef.current, inst.id);
                dragIdRef.current = null;
                setDragOverId(null);
              }}
              onDragEnd={() => { dragIdRef.current = null; setDragOverId(null); }}
            >
              <ProjectModuleChainSlotHeader
                icon={icon}
                label={label}
                expanded={expandedId === inst.id}
                onToggleExpand={() => setExpandedId(cur => cur === inst.id ? null : inst.id)}
                onRemove={() => removeInstance(inst)}
                onReset={inst.type === 'plugin' ? undefined : getResetHandler(inst.type, onTransformChange, onProcessingChange)}
                enabled={inst.enabled}
                onToggleEnabled={inst.type === 'plugin' ? () => toggleInstanceEnabled(inst.id) : undefined}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdRef.current = inst.id; }}
                onPointerDown={(e) => startPointerDrag(e, inst.id)}
              />
              {expandedId === inst.id && (
                <div className="module-chain-slot-body">
                  <StepBody
                    inst={inst}
                    transform={transform}
                    onTransformChange={onTransformChange}
                    processing={processing}
                    onProcessingChange={onProcessingChange}
                    onUploadImage={onUploadImage}
                    userRole={userRole}
                    onPatchInstance={patchInstanceParams}
                    ambientPaletteEmpty={ambientPaletteEmpty}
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
    case 'opacity':
      return () => {}; // unreachable — excluded from availableTypes, see PROCESSOR_ICONS comment
  }
}

function ProjectModuleChainSlotHeader({
  icon: Icon, label, expanded, onToggleExpand, onRemove, onReset, enabled, onToggleEnabled, onDragStart, onPointerDown,
}: {
  icon: ComponentType<{ size?: number }>;
  label: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onRemove: () => void;
  /** Undefined hides the reset button — plugin instances have no shared default state to reset to. */
  onReset?: () => void;
  enabled: boolean;
  /** Undefined hides the eye toggle — only plugin instances can be bypassed in place. */
  onToggleEnabled?: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const { t } = useT();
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
      <span className="module-chain-slot-name">{label}</span>
      {onToggleEnabled && (
        <button
          className="module-chain-slot-reset"
          title={enabled ? t('moduleChainStepHide') : t('moduleChainStepShow')}
          onClick={(e) => { e.stopPropagation(); onToggleEnabled(); }}
        >
          {enabled ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
      )}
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

function StepBody({ inst, transform, onTransformChange, processing, onProcessingChange, onUploadImage, userRole, onPatchInstance, ambientPaletteEmpty }: {
  inst: LayerProcessorInstance;
  transform: EffectTransform;
  onTransformChange: (patch: Partial<EffectTransform>) => void;
  processing: ProcessorChainFields;
  onProcessingChange: OnProcessingChange;
  onUploadImage?: (file: File) => Promise<string>;
  userRole?: 'user' | 'admin';
  onPatchInstance: (instanceId: string, paramsPatch: Record<string, unknown>) => void;
  ambientPaletteEmpty: boolean;
}) {
  const { t } = useT();
  switch (inst.type) {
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
    case 'opacity':
      return null; // unreachable — excluded from availableTypes, see PROCESSOR_ICONS comment
    case 'plugin': {
      const onChange = (patch: Record<string, unknown>) => onPatchInstance(inst.id, patch);
      if (inst.kind === 'aiCustom') {
        // A library-sourced instance is "finished" — see ModuleChainList.tsx's matching comment.
        const isFinished = typeof inst.params.__savedProcessorId === 'string' || typeof inst.params.__globalProcessorId === 'string';
        return (
          <>
            {!isFinished && (
              <AiProcessorPromptSection instanceId={inst.id} params={inst.params} userRole={userRole} onChange={onChange} />
            )}
            {aiSourceUsesFont(typeof inst.params.source === 'string' ? inst.params.source : '') && (
              <AiProcessorFontSection instanceId={inst.id} params={inst.params} onChange={onChange} />
            )}
            {aiSourceUsesPalette(typeof inst.params.source === 'string' ? inst.params.source : '') && (
              <ProcessorPaletteSection
                instanceId={inst.id}
                params={inst.params}
                onChange={onChange}
                fallbackHint={t('processorPaletteFallbackHintProject')}
                ambientPaletteEmpty={ambientPaletteEmpty}
              />
            )}
            <AiProcessorParamsSection instanceId={inst.id} params={inst.params} onChange={onChange} onUploadImage={onUploadImage} />
          </>
        );
      }
      if (isBuiltinProcessorKind(inst.kind)) {
        const def = BUILTIN_PROCESSOR_REGISTRY[inst.kind];
        return (
          <>
            <SchemaParamsPanel
              schema={def.params}
              current={{ ...getBuiltinProcessorDefaults(inst.kind), ...inst.params }}
              onChange={onChange}
              resetTitle={t('resetTransform')}
            />
            {def.usesPalette && (
              <ProcessorPaletteSection
                instanceId={inst.id}
                params={inst.params}
                onChange={onChange}
                bare
                fallbackHint={t('processorPaletteFallbackHintProject')}
                ambientPaletteEmpty={ambientPaletteEmpty}
              />
            )}
          </>
        );
      }
      return null;
    }
  }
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
