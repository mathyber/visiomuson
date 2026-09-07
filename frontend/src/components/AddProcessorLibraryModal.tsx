import { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, type GlobalAiProcessor, type SavedAiProcessor } from '../api/client.js';
import { useT } from '../i18n/index.js';
import VisualPickerModal, { type PickerPreviewData, type PickerTab } from './VisualPickerModal.js';
import type { PreviewRenderer } from './VisualPickerPreviewCanvas.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { AudioData } from '@shared/audioData.js';
import type { ProcessorModule } from '@shared/modules/types.js';
import { BUILTIN_PROCESSOR_REGISTRY, builtinProcessorKinds, type BuiltinProcessorKind } from '@shared/modules/processors/builtinRegistry.js';
import { loadSampleInputImage } from './layersSidebar/captureAiProcessorThumbnail.js';

/** Picker item key for the processor library — `builtin:` (hardcoded, from `builtinRegistry.ts`,
 * no network fetch) alongside `saved:`/`global:` (AI-generated, via `api.aiProcessors`). Much
 * simpler than AddVisualLayerModal.tsx's `AddVisualKey`: no spectrum/3d branches. */
export type ProcessorLibraryKey = `builtin:${string}` | `saved:${string}` | `global:${string}`;

function parseProcessorKey(item: ProcessorLibraryKey): ['builtin' | 'saved' | 'global', string] {
  const sep = item.indexOf(':');
  return [item.slice(0, sep) as 'builtin' | 'saved' | 'global', item.slice(sep + 1)];
}

/** What the picker hands back on selection — the caller (ModuleChainList.tsx/
 * ProjectModuleChainList.tsx) builds the actual `PluginProcessorInstance` from this, since only it
 * knows whether it's appending to a layer's or the project's `processors[]`. */
export type ProcessorLibraryPick =
  | { source: 'builtin'; kind: BuiltinProcessorKind }
  | { source: 'ai'; processor: SavedAiProcessor | GlobalAiProcessor };

// Global (admin-curated) AI processors blend into the same tab as built-ins — same treatment
// AddVisualLayerModal.tsx gives global AI *effects* (folded into their category tab, marked only
// by a small badge) — rather than a near-always-empty tab of their own.
const BUILTIN_TAB_KEY = '__builtinProcessors';
const SAVED_TAB_KEY = '__savedAiProcessors';
// Unused (every item supplies palette-agnostic previews — built-ins ignore palette entirely,
// AI ones use a static thumbnail) but VisualPickerModal's Props still require a paletteName.
const UNUSED_PREVIEW_PALETTE = 'neon';
// PickerPreviewData.icon is declared but never actually rendered anywhere in VisualPickerModal.tsx
// — every item here just supplies '' to satisfy the required field.
const UNUSED_ICON = '';

/**
 * Demo-only param overrides for kinds whose real schema default is visually neutral — `opacity`
 * (1 = fully opaque) and `postFx` (blur/brightness/etc. all at their "off" value) are neutral *by
 * definition of what the op means*, unlike every other built-in, whose own `process()` happens to
 * fall back to a non-trivial value even with empty params (e.g. `GlitchProcessor`'s internal
 * `?? 0.41`) — so the live card would otherwise just show the untouched sample photo, indistinct
 * from "no effect". Layered only onto this preview's `draw()` call, never onto the real instance
 * `applyLibraryPick` creates on selection — that still starts at the actual registry default,
 * same neutral starting point every fixed step always had.
 */
const PREVIEW_PARAMS_OVERRIDE: Partial<Record<BuiltinProcessorKind, Record<string, unknown>>> = {
  opacity: { opacity: 0.55 },
  // blurPx is a 1080p-equivalent setting now (BlurProcessor scales it by generatorResScale), and
  // this card renders at VISUAL_PREVIEW_H=480 — ~0.44x — so the demo value is pre-multiplied back
  // up to keep the card looking the same as before that normalization.
  blur: { blurPx: 14 },
  colorGrade: { brightness: 1.15, saturation: 1.6, contrast: 1.15 },
};

/** Live preview for a built-in kind — unlike AI-generated items (static thumbnail, captured once
 * at save time via captureAiProcessorThumbnail.ts), a built-in is real fast Canvas2D code, so it
 * can render live in the picker grid the same way a hand-written effect card does. Feeds the same
 * sample "before" photo `captureAiProcessorThumbnail.ts` uses as `process()`'s input, loaded once
 * in `warmUp()` (image loading is inherently async — VisualPickerPreviewCanvas.tsx awaits this
 * before its first `draw()` call), advancing its own elapsed-time counter from `data.deltaTime`
 * the same way a stateful effect would (this component's `draw()` signature has no explicit
 * timeSec, only `data`). */
class BuiltinPreviewRenderer implements PreviewRenderer {
  private readonly instance: ProcessorModule;
  private readonly kind: BuiltinProcessorKind;
  private inputImage: HTMLImageElement | null = null;
  private elapsedSec = 0;

  constructor(kind: BuiltinProcessorKind) {
    this.kind = kind;
    this.instance = new BUILTIN_PROCESSOR_REGISTRY[kind].ctor();
  }

  async warmUp(): Promise<void> {
    this.inputImage = await loadSampleInputImage();
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, _palette: string[], params?: Record<string, unknown>): void {
    if (!this.inputImage) return;
    this.elapsedSec += data.deltaTime;
    const effectiveParams = { ...params, ...PREVIEW_PARAMS_OVERRIDE[this.kind] };
    this.instance.process(this.inputImage, ctx, width, height, data, this.elapsedSec, effectiveParams);
  }

  dispose(): void {
    this.instance.dispose?.();
  }
}

interface Props {
  /** Gates the "Мои" tab (a user's saved AI processors) — same `aiEffectsEnabled` flag
   * MyAiProcessorsTab.tsx and the generation calls themselves gate on. */
  aiEffectsEnabled?: boolean;
  onSelect: (pick: ProcessorLibraryPick) => void;
  onClose: () => void;
}

/**
 * Library picker for the repeatable "plugin" processor slot's "Прочее…" add-menu entry — the
 * processor-step counterpart of AddVisualLayerModal.tsx, reusing the same generic, unmodified
 * VisualPickerModal.tsx. Two tabs: a combined built-in+global-AI tab (badge marks the AI-sourced
 * ones, same as effects) and "Мои" (personal saved AI) — no category sub-tabs, no Favorites (see
 * CLAUDE.md's AI-processor-library notes for why). Built-ins render live (see
 * `BuiltinPreviewRenderer` above); AI items render a static thumbnail (captured once at save time)
 * since there's no live `process()` preview mechanism for LLM-generated code outside a real project.
 */
export default function AddProcessorLibraryModal({ aiEffectsEnabled = false, onSelect, onClose }: Props) {
  const { t, lang } = useT();

  const [savedProcessors, setSavedProcessors] = useState<SavedAiProcessor[]>([]);
  useEffect(() => {
    if (!aiEffectsEnabled) return;
    let cancelled = false;
    api.aiProcessors.savedList().then((items) => { if (!cancelled) setSavedProcessors(items); }).catch(() => {});
    return () => { cancelled = true; };
  }, [aiEffectsEnabled]);

  // Admin-curated, publicly-visible — fetched unconditionally, unlike savedProcessors above: every
  // user sees these, allowlisted for AI effects or not (same as AddVisualLayerModal.tsx's globalEffects).
  const [globalProcessors, setGlobalProcessors] = useState<GlobalAiProcessor[]>([]);
  useEffect(() => {
    let cancelled = false;
    api.aiProcessors.globalList().then((items) => { if (!cancelled) setGlobalProcessors(items); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const isAiSourced = (item: ProcessorLibraryKey) => parseProcessorKey(item)[0] !== 'builtin';
  // Only 'global' counts as AI-sourced for the badge here — 'saved' items live in their own "Мои"
  // tab, where a badge marking them as AI would be redundant (everything there already is).
  const isGlobalAi = (item: ProcessorLibraryKey) => parseProcessorKey(item)[0] === 'global';

  const previewData = useMemo<PickerPreviewData<ProcessorLibraryKey>>(() => {
    const entries = [
      ...builtinProcessorKinds.map((kind) => [`builtin:${kind}` as const, {
        label: BUILTIN_PROCESSOR_REGISTRY[kind].label,
        icon: UNUSED_ICON,
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      ...savedProcessors.map((p) => [`saved:${p.id}` as const, {
        label: { en: p.name, ru: p.name },
        icon: UNUSED_ICON,
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      ...globalProcessors.map((p) => [`global:${p.id}` as const, {
        label: { en: p.name, ru: p.name },
        icon: UNUSED_ICON,
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
    ];
    return Object.fromEntries(entries) as PickerPreviewData<ProcessorLibraryKey>;
  }, [savedProcessors, globalProcessors]);

  const tabs = useMemo<PickerTab<ProcessorLibraryKey>[]>(() => {
    const list: PickerTab<ProcessorLibraryKey>[] = [
      {
        key: BUILTIN_TAB_KEY,
        label: t('pickerCategoryGlobalProcessors'),
        items: [
          ...builtinProcessorKinds.map((kind) => `builtin:${kind}` as const),
          ...globalProcessors.map((p) => `global:${p.id}` as const),
        ],
      },
    ];
    if (aiEffectsEnabled) {
      list.push({
        key: SAVED_TAB_KEY,
        label: t('pickerCategorySavedProcessors'),
        items: savedProcessors.map((p) => `saved:${p.id}` as const),
        emptyState: savedProcessors.length === 0 ? t('addProcessorLibrarySavedEmpty') : undefined,
      });
    }
    return list;
  }, [aiEffectsEnabled, savedProcessors, globalProcessors, t]);

  return (
    <VisualPickerModal
      title={t('addProcessorLibraryTitle')}
      paletteName={UNUSED_PREVIEW_PALETTE}
      tabs={tabs}
      defaultTabKey={BUILTIN_TAB_KEY}
      onSelect={(item) => {
        const [source, id] = parseProcessorKey(item);
        if (source === 'builtin') {
          onSelect({ source: 'builtin', kind: id as BuiltinProcessorKind });
          return;
        }
        const record = source === 'saved'
          ? savedProcessors.find((p) => p.id === id)
          : globalProcessors.find((p) => p.id === id);
        if (record) onSelect({ source: 'ai', processor: record });
      }}
      onClose={onClose}
      previewData={previewData}
      lang={lang}
      createRenderer={(item) => {
        const [source, id] = parseProcessorKey(item);
        return source === 'builtin' ? new BuiltinPreviewRenderer(id as BuiltinProcessorKind) : { draw: () => {} };
      }}
      isStaticThumbnailItem={isAiSourced}
      getThumbnailUrl={(item) => {
        const [source, id] = parseProcessorKey(item);
        if (source === 'saved') return savedProcessors.find((p) => p.id === id)?.thumbnailUrl;
        if (source === 'global') return globalProcessors.find((p) => p.id === id)?.thumbnailUrl;
        return undefined;
      }}
      badgeForItem={(item) => (isGlobalAi(item) ? <Sparkles size={10} /> : undefined)}
      badgeTitle={t('pickerAiBadgeTooltip')}
      searchPlaceholder={t('pickerSearchPlaceholder')}
      searchNoResultsLabel={t('pickerSearchNoResults')}
    />
  );
}
