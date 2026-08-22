import { useEffect, useMemo, useState } from 'react';
import { api, type GlobalAiProcessor, type SavedAiProcessor } from '../api/client.js';
import { useT } from '../i18n/index.js';
import VisualPickerModal, { type PickerPreviewData, type PickerTab } from './VisualPickerModal.js';
import type { PreviewRenderer } from './VisualPickerPreviewCanvas.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { AudioData } from '@shared/audioData.js';
import type { ProcessorModule } from '@shared/modules/types.js';
import { BUILTIN_PROCESSOR_REGISTRY, builtinProcessorKinds, type BuiltinProcessorKind } from '@shared/modules/processors/builtinRegistry.js';
import { buildSampleInputCanvas } from './layersSidebar/captureAiProcessorThumbnail.js';

/** Picker item key for the AI-processor library — `builtin:` (hardcoded, from
 * `builtinRegistry.ts`, no network fetch) alongside `saved:`/`global:` (AI-generated, via
 * `api.aiProcessors`). Much simpler than AddVisualLayerModal.tsx's `AddVisualKey`: no spectrum/3d
 * branches. */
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

const BUILTIN_TAB_KEY = '__builtinProcessors';
const SAVED_TAB_KEY = '__savedAiProcessors';
const GLOBAL_TAB_KEY = '__globalAiProcessors';
// Unused (every item supplies palette-agnostic previews — built-ins ignore palette entirely,
// AI ones use a static thumbnail) but VisualPickerModal's Props still require a paletteName.
const UNUSED_PREVIEW_PALETTE = 'neon';

/** Live preview for a built-in kind — unlike AI-generated items (static thumbnail, captured once
 * at save time via captureAiProcessorThumbnail.ts), a built-in is real fast Canvas2D code, so it
 * can render live in the picker grid the same way a hand-written effect card does. Feeds the same
 * synthesized sample "before" image `captureAiProcessorThumbnail.ts` uses as `process()`'s input,
 * advancing its own elapsed-time counter from `data.deltaTime` the same way a stateful effect would
 * (this component's `draw()` signature has no explicit timeSec, only `data`). */
class BuiltinPreviewRenderer implements PreviewRenderer {
  private readonly instance: ProcessorModule;
  private readonly inputCanvas = buildSampleInputCanvas();
  private elapsedSec = 0;

  constructor(kind: BuiltinProcessorKind) {
    this.instance = new BUILTIN_PROCESSOR_REGISTRY[kind].ctor();
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, _palette: string[], params?: Record<string, unknown>): void {
    this.elapsedSec += data.deltaTime;
    this.instance.process(this.inputCanvas, ctx, width, height, data, this.elapsedSec, params ?? {});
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
 * VisualPickerModal.tsx. Three tabs ("Встроенные"/"Мои"/no category sub-tabs, no Favorites — see
 * CLAUDE.md's AI-processor-library notes for why): built-ins render live (see
 * `BuiltinPreviewRenderer` above), saved/global AI items render a static thumbnail (captured once
 * at save time) since there's no live `process()` preview mechanism for LLM-generated code outside
 * a real project.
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

  const previewData = useMemo<PickerPreviewData<ProcessorLibraryKey>>(() => {
    const entries = [
      ...builtinProcessorKinds.map((kind) => [`builtin:${kind}` as const, {
        label: BUILTIN_PROCESSOR_REGISTRY[kind].label,
        icon: BUILTIN_PROCESSOR_REGISTRY[kind].icon,
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      ...savedProcessors.map((p) => [`saved:${p.id}` as const, {
        label: { en: p.name, ru: p.name },
        icon: '✨',
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      ...globalProcessors.map((p) => [`global:${p.id}` as const, {
        label: { en: p.name, ru: p.name },
        icon: '✨',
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
        items: builtinProcessorKinds.map((kind) => `builtin:${kind}` as const),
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
    list.push({
      key: GLOBAL_TAB_KEY,
      label: t('pickerCategoryGlobalAiProcessors'),
      items: globalProcessors.map((p) => `global:${p.id}` as const),
      emptyState: globalProcessors.length === 0 ? t('addProcessorLibraryGlobalEmpty') : undefined,
    });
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
      searchPlaceholder={t('pickerSearchPlaceholder')}
      searchNoResultsLabel={t('pickerSearchNoResults')}
    />
  );
}
