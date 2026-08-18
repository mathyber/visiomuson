import { useEffect, useMemo, useState } from 'react';
import {
  createEffectInstance,
  EFFECT_CATEGORY_LABELS,
  EFFECT_CATEGORY_ORDER,
  getEffectCategory,
  getEffectDefaultPaletteColors,
  getEffectNamesForRole,
  resolvePaletteColors,
  type EffectName,
} from '@shared/effects/registry.js';
import { createSpectrumRenderer, spectrumStylesForPicker, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { threeDEffectNames, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { useT } from '../i18n/index.js';
import { api, type GlobalAiEffect, type SavedAiEffect } from '../api/client.js';
import type { EffectLayerPreviewData } from './Sidebar.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from './threeDPreviewData.js';
import { ThreeDPreviewRenderer } from '../visualizer/threeDPreviewRenderer.js';
import type { PreviewRenderer } from './VisualPickerPreviewCanvas.js';
import VisualPickerModal, { type PickerPreviewData } from './VisualPickerModal.js';

export type AddVisualKey = `effect:${EffectName}` | `spectrum:${SpectrumStyle}` | `3d:${ThreeDEffectName}` | `saved:${string}` | `global:${string}`;

export function effectVisualKey(name: EffectName): AddVisualKey {
  return `effect:${name}`;
}

export function spectrumVisualKey(style: SpectrumStyle): AddVisualKey {
  return `spectrum:${style}`;
}

export function threeDVisualKey(name: ThreeDEffectName): AddVisualKey {
  return `3d:${name}`;
}

export function savedEffectVisualKey(id: string): AddVisualKey {
  return `saved:${id}`;
}

export function globalEffectVisualKey(id: string): AddVisualKey {
  return `global:${id}`;
}

const SPECTRUM_CATEGORY_KEY = '__spectrumLayer';
const THREE_D_CATEGORY_KEY = '__threeDLayer';
// Sorted first in categoryOrder below — a user's own saved AI effects (see CLAUDE.md) are
// personal/dynamic data, not part of any static EffectCategory.
const SAVED_CATEGORY_KEY = '__savedAiEffects';

function parseKey(item: AddVisualKey): ['effect', EffectName] | ['spectrum', SpectrumStyle] | ['3d', ThreeDEffectName] | ['saved', string] | ['global', string] {
  const sep = item.indexOf(':');
  const kind = item.slice(0, sep) as 'effect' | 'spectrum' | '3d' | 'saved' | 'global';
  const name = item.slice(sep + 1);
  if (kind === 'spectrum') return ['spectrum', name as SpectrumStyle];
  if (kind === '3d') return ['3d', name as ThreeDEffectName];
  if (kind === 'saved') return ['saved', name];
  if (kind === 'global') return ['global', name];
  return ['effect', name as EffectName];
}

/** A saved/global effect's code+schema, wrapped as a PreviewRenderer via a plain AiCustomEffect
 * instance — params are baked into the closure (draw() at generation-time and beyond never
 * marshals a live `params` argument through PickerCard/VisualPickerPreviewCanvas, unlike a real
 * layer's own thumbnail) since the schema's `default`s already ARE the values to preview (see
 * AiEffectPromptSection.tsx's bakeParamSchema — that's the whole point of baking them in at save
 * time). Falls back to a no-op renderer if the record went missing between list and render (e.g.
 * deleted from another tab) rather than crashing the picker. */
function createAiEffectRenderer(record: { code: string; paramSchema: ParamSchema } | undefined): PreviewRenderer {
  if (!record) return { draw: () => {} };
  const inner = createEffectInstance('aicustom');
  const params: Record<string, unknown> = {
    aiSource: record.code,
    aiParamSchema: record.paramSchema,
    ...Object.fromEntries(Object.entries(record.paramSchema).map(([key, def]) => [key, def.default])),
  };
  return {
    draw: (ctx, data, width, height, palette) => inner.draw(ctx, data, width, height, palette, params),
    warmUp: () => inner.warmUp?.(params),
    dispose: () => inner.dispose?.(),
  };
}

interface Props {
  userRole: 'user' | 'admin';
  /** Gates the "Мои эффекты" section (a user's saved AI effects) — same allowlist flag as
   * generating them in the first place. */
  aiEffectsEnabled?: boolean;
  /** Preselects a card, e.g. when reopening this modal from an existing effect/spectrum/3d layer's editor. */
  current?: AddVisualKey;
  paletteName: string;
  customPalette?: string[];
  /** True when the layer being edited hasn't had a palette explicitly picked yet (still on
   * whatever its current effect's own default is — or there's no layer yet, e.g. adding a brand
   * new one). While true, effect cards preview in their own default palette instead of the shared
   * paletteName/customPalette, so browsing effects shows each one at its best. */
  layerPaletteIsDefault?: boolean;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  threeDEffectPreviewData: ThreeDEffectPreviewData;
  onSelectEffect: (name: EffectName) => void;
  onSelectSpectrum: (style: SpectrumStyle) => void;
  onSelect3d: (name: ThreeDEffectName) => void;
  onSelectSavedEffect: (effect: SavedAiEffect) => void;
  onSelectGlobalEffect: (effect: GlobalAiEffect) => void;
  onClose: () => void;
}

export default function AddVisualLayerModal({
  userRole,
  aiEffectsEnabled = false,
  current,
  paletteName,
  customPalette,
  layerPaletteIsDefault = false,
  effectLayerPreviewData,
  spectrumStylePreviewData,
  threeDEffectPreviewData,
  onSelectEffect,
  onSelectSpectrum,
  onSelect3d,
  onSelectSavedEffect,
  onSelectGlobalEffect,
  onClose,
}: Props) {
  const { t, lang } = useT();

  // 'aicustom' has its own dedicated "Add AI effect" button (LayersListSection.tsx) instead of a
  // card in this grid — it isn't a pick-a-preset flow like every other item here (its "content" is
  // an AI-generated prompt, not a selection), so it's excluded unconditionally, not gated.
  const effectNames = useMemo(
    () => getEffectNamesForRole(userRole).filter((name) => name !== 'aicustom'),
    [userRole],
  );
  const spectrumStyleList = useMemo(() => spectrumStylesForPicker(), []);

  const [savedEffects, setSavedEffects] = useState<SavedAiEffect[]>([]);
  useEffect(() => {
    if (!aiEffectsEnabled) return;
    let cancelled = false;
    api.aiEffects.savedList().then((items) => { if (!cancelled) setSavedEffects(items); }).catch(() => {});
    return () => { cancelled = true; };
  }, [aiEffectsEnabled]);

  // Admin-curated, publicly-visible (CLAUDE.md) — fetched unconditionally, unlike savedEffects
  // above: every user sees these, allowlisted for AI effects or not.
  const [globalEffects, setGlobalEffects] = useState<GlobalAiEffect[]>([]);
  useEffect(() => {
    let cancelled = false;
    api.aiEffects.globalList().then((items) => { if (!cancelled) setGlobalEffects(items); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const items = useMemo<AddVisualKey[]>(() => [
    ...savedEffects.map((e) => `saved:${e.id}` as const),
    ...globalEffects.map((e) => `global:${e.id}` as const),
    ...spectrumStyleList.map((style) => `spectrum:${style}` as const),
    ...effectNames.map((name) => `effect:${name}` as const),
    ...threeDEffectNames.map((name) => `3d:${name}` as const),
  ], [savedEffects, globalEffects, spectrumStyleList, effectNames]);

  const previewData = useMemo<PickerPreviewData<AddVisualKey>>(() => {
    const entries = [
      ...savedEffects.map((e) => [`saved:${e.id}` as const, {
        label: { en: e.name, ru: e.name },
        icon: '✨',
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      // No "AI effect" branding on purpose — these are meant to be indistinguishable from a
      // hand-written effect (see CLAUDE.md), unlike the personal savedEffects section above.
      ...globalEffects.map((e) => [`global:${e.id}` as const, {
        label: { en: e.name, ru: e.name },
        icon: e.icon,
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      ...spectrumStyleList.map((style) => [`spectrum:${style}` as const, spectrumStylePreviewData[style]] as const),
      ...effectNames.map((name) => [`effect:${name}` as const, effectLayerPreviewData[name]] as const),
      ...threeDEffectNames.map((name) => [`3d:${name}` as const, threeDEffectPreviewData[name]] as const),
    ];
    return Object.fromEntries(entries) as PickerPreviewData<AddVisualKey>;
  }, [savedEffects, globalEffects, spectrumStyleList, effectNames, spectrumStylePreviewData, effectLayerPreviewData, threeDEffectPreviewData]);

  return (
    <VisualPickerModal
      title={t('chooseVisualLayer')}
      current={current}
      paletteName={paletteName}
      customPalette={customPalette}
      getItemPalette={layerPaletteIsDefault ? (item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'effect') return getEffectDefaultPaletteColors(name);
        if (kind === 'saved') return resolvePaletteColors(savedEffects.find((e) => e.id === name)?.defaultPalette);
        if (kind === 'global') return resolvePaletteColors(globalEffects.find((e) => e.id === name)?.defaultPalette);
        return undefined;
      } : undefined}
      items={items}
      onSelect={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'spectrum') onSelectSpectrum(name);
        else if (kind === '3d') onSelect3d(name);
        else if (kind === 'saved') {
          const record = savedEffects.find((e) => e.id === name);
          if (record) onSelectSavedEffect(record);
        } else if (kind === 'global') {
          const record = globalEffects.find((e) => e.id === name);
          if (record) onSelectGlobalEffect(record);
        } else onSelectEffect(name);
      }}
      onClose={onClose}
      previewData={previewData}
      lang={lang}
      createRenderer={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'spectrum') return createSpectrumRenderer(name);
        if (kind === '3d') return new ThreeDPreviewRenderer(name);
        if (kind === 'saved') return createAiEffectRenderer(savedEffects.find((e) => e.id === name));
        if (kind === 'global') return createAiEffectRenderer(globalEffects.find((e) => e.id === name));
        return createEffectInstance(name, `add-visual-picker:${item}`);
      }}
      isSecondaryItem={(item) => {
        const [kind, name] = parseKey(item);
        return kind === 'effect' && effectLayerPreviewData[name]?.adminOnly === true;
      }}
      secondarySectionTitle={t('pickerAdminEffectsSection')}
      sensitivity={(item) => (parseKey(item)[0] === 'spectrum' ? 6 : undefined)}
      getCategory={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'spectrum') return SPECTRUM_CATEGORY_KEY;
        if (kind === '3d') return THREE_D_CATEGORY_KEY;
        if (kind === 'saved') return SAVED_CATEGORY_KEY;
        // Blended into the same real EffectCategory buckets as hand-written effects — no
        // dedicated "AI" section, per CLAUDE.md (indistinguishable from a regular effect).
        if (kind === 'global') return globalEffects.find((e) => e.id === name)?.category;
        return getEffectCategory(name);
      }}
      categoryOrder={[SAVED_CATEGORY_KEY, SPECTRUM_CATEGORY_KEY, ...EFFECT_CATEGORY_ORDER, THREE_D_CATEGORY_KEY]}
      categoryLabel={(key) => {
        if (key === SAVED_CATEGORY_KEY) return t('pickerCategorySavedEffects');
        if (key === SPECTRUM_CATEGORY_KEY) return t('pickerCategorySpectrum');
        if (key === THREE_D_CATEGORY_KEY) return t('pickerCategory3d');
        return EFFECT_CATEGORY_LABELS[key as keyof typeof EFFECT_CATEGORY_LABELS]?.[lang] ?? key;
      }}
      isDeletableItem={(item) => {
        const [kind] = parseKey(item);
        return kind === 'saved' || (kind === 'global' && userRole === 'admin');
      }}
      onDeleteItem={(item) => {
        const [kind, id] = parseKey(item);
        if (kind === 'global') {
          void api.aiEffects.globalDelete(id)
            .then(() => setGlobalEffects((prev) => prev.filter((e) => e.id !== id)))
            .catch(() => {});
          return;
        }
        void api.aiEffects.savedDelete(id)
          .then(() => setSavedEffects((prev) => prev.filter((e) => e.id !== id)))
          .catch(() => {});
      }}
      deleteTitle={(item) => (parseKey(item)[0] === 'global' ? t('aiEffectDeleteGlobalTitle') : t('aiEffectSavedDeleteTitle'))}
    />
  );
}
