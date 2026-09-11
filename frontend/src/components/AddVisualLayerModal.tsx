import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import Loader from './Loader.js';
import {
  createEffectInstance,
  EFFECT_CATEGORY_LABELS,
  EFFECT_CATEGORY_ORDER,
  getEffectCategory,
  getEffectDefaultPaletteColors,
  getEffectNamesForRole,
  getEffectSchema,
  resolvePaletteColors,
  type EffectName,
} from '@shared/effects/registry.js';
import { createSpectrumRenderer, spectrumStylesForPicker, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { threeDEffectNames, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { useT } from '../i18n/index.js';
import { api, type FavoriteKind, type FavoriteRef, type GlobalAiEffect, type SavedAiEffect } from '../api/client.js';
import type { EffectLayerPreviewData } from './Sidebar.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from './threeDPreviewData.js';
import { ThreeDPreviewRenderer } from '../visualizer/threeDPreviewRenderer.js';
import type { PreviewRenderer } from './VisualPickerPreviewCanvas.js';
import VisualPickerModal, { type PickerPreviewData, type PickerTab } from './VisualPickerModal.js';
import { STARTER_VISUAL_KEYS } from './addVisualStarterList.js';
import {
  effectVisualKey,
  globalEffectVisualKey,
  parseKey,
  savedEffectVisualKey,
  spectrumVisualKey,
  threeDVisualKey,
  type AddVisualKey,
} from './addVisualKey.js';

export type { AddVisualKey } from './addVisualKey.js';
export { effectVisualKey, globalEffectVisualKey, parseKey, savedEffectVisualKey, spectrumVisualKey, threeDVisualKey } from './addVisualKey.js';

// Only for the picker's own preview cards — a real newly-added layer still starts with this
// param at its schema default (null), same as any other effect param. Purely cosmetic, so a
// generic "does this effect have an image param" check covers any future cover-art-style effect
// (today only CoverRevealEffect's 'coverImage'), not just this one by name.
const DEMO_COVER_IMAGE_URL = '/visiomuson-demo-cover.png';

function firstImageParamKey(schema: ParamSchema | undefined): string | undefined {
  if (!schema) return undefined;
  return Object.entries(schema).find(([, def]) => def.type === 'image')?.[0];
}

const FAVORITES_TAB_KEY = '__favorites';
const SPECTRUM_CATEGORY_KEY = '__spectrumLayer';
const THREE_D_CATEGORY_KEY = '__threeDLayer';
// Sorted first in the tab order below — a user's own saved AI effects (see CLAUDE.md) are
// personal/dynamic data, not part of any static EffectCategory.
const SAVED_CATEGORY_KEY = '__savedAiEffects';
// Admin-only effects (debug/parked, see EffectDefinition.adminOnly) get their own tab instead of
// being scattered across every category tab they'd otherwise belong to — only admins ever see
// this tab (getEffectNamesForRole already strips adminOnly names for everyone else).
const ADMIN_EFFECTS_CATEGORY_KEY = '__adminEffects';

// FavoriteKind and AddVisualKey's prefix use the exact same 5 strings by design (see
// backend/src/db/schema.ts's favoriteEffects.kind enum) — no translation table needed.
function favoriteRefToKey(ref: FavoriteRef): AddVisualKey {
  return `${ref.kind}:${ref.refId}` as AddVisualKey;
}

function keyToFavoriteKind(item: AddVisualKey): FavoriteKind {
  return parseKey(item)[0];
}

/** A saved/global effect's code+schema, wrapped as a PreviewRenderer via a plain AiCustomEffect
 * instance — params are baked into the closure (draw() at generation-time and beyond never
 * marshals a live `params` argument through PickerCard/VisualPickerPreviewCanvas, unlike a real
 * layer's own thumbnail) since the schema's `default`s already ARE the values to preview (see
 * AiEffectPromptSection.tsx's bakeParamSchema — that's the whole point of baking them in at save
 * time). Falls back to a no-op renderer if the record went missing between list and render (e.g.
 * deleted from another tab) rather than crashing the picker. Unused for cards that render a
 * static thumbnail instead (see isStaticThumbnailItem below) — kept for completeness/fallback.
 */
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

  // Favorites apply to every item kind (2D/3D/spectrum/saved/global), not just AI effects — see
  // CLAUDE.md. Fetched for any signed-in user regardless of aiEffectsEnabled.
  const [favorites, setFavorites] = useState<FavoriteRef[]>([]);
  // Distinguishes "no favorites yet" from "haven't heard back yet" — without this, the Favorites
  // tab would render its starter fallback immediately, then visibly swap to the user's real
  // favorites a moment later once the fetch resolves. See favoriteItems below.
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api.favorites.list()
      .then((items) => { if (!cancelled) setFavorites(items); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setFavoritesLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  const items = useMemo<AddVisualKey[]>(() => [
    ...savedEffects.map((e) => `saved:${e.id}` as const),
    ...globalEffects.map((e) => `global:${e.id}` as const),
    ...spectrumStyleList.map((style) => `spectrum:${style}` as const),
    ...effectNames.map((name) => `effect:${name}` as const),
    ...threeDEffectNames.map((name) => `3d:${name}` as const),
  ], [savedEffects, globalEffects, spectrumStyleList, effectNames]);

  const itemExists = useCallback((item: AddVisualKey) => items.includes(item), [items]);

  // The Favorites tab shows the user's explicit picks; until they've starred anything, it falls
  // back to a hand-picked starter list — deliberately NOT "recently used": a user who just now
  // used an effect once didn't necessarily mean to endorse it as a favorite, so this tab should
  // only ever reflect an explicit star, not a side-effect of normal browsing.
  const favoriteItems = useMemo<AddVisualKey[]>(() => {
    // Show nothing (→ a loading spinner, see the tabs list below) rather than guess at starter
    // content that would just get replaced once the real favorites arrive.
    if (!favoritesLoaded) return [];
    const fromFavorites = favorites.map(favoriteRefToKey).filter(itemExists);
    if (fromFavorites.length > 0) return fromFavorites;
    return STARTER_VISUAL_KEYS.filter(itemExists);
  }, [favorites, favoritesLoaded, itemExists]);

  const favoriteKeySet = useMemo(() => new Set(favorites.map(favoriteRefToKey)), [favorites]);

  const toggleFavorite = useCallback((item: AddVisualKey) => {
    const kind = keyToFavoriteKind(item);
    const [, refId] = parseKey(item);
    const isFav = favoriteKeySet.has(item);
    // Optimistic — the star should react immediately, not after a round-trip.
    setFavorites((prev) => (isFav ? prev.filter((f) => f.refId !== refId || f.kind !== kind) : [...prev, { kind, refId, createdAt: Date.now() }]));
    const request = isFav ? api.favorites.remove(kind, refId) : api.favorites.add(kind, refId);
    void request.catch(() => {
      // Roll back on failure.
      setFavorites((prev) => (isFav ? [...prev, { kind, refId, createdAt: Date.now() }] : prev.filter((f) => f.refId !== refId || f.kind !== kind)));
    });
  }, [favoriteKeySet]);

  const previewData = useMemo<PickerPreviewData<AddVisualKey>>(() => {
    const entries = [
      ...savedEffects.map((e) => [`saved:${e.id}` as const, {
        label: { en: e.name, ru: e.name },
        icon: '✨',
        audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
      }] as const),
      // No "AI effect" branding in the label itself — the small badge (badgeForItem below) marks
      // it instead, now that AI effect volume makes the old "fully indistinguishable" approach
      // (see git history) unworkable for browsing (see CLAUDE.md).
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

  const isAiSourced = useCallback((item: AddVisualKey) => {
    const [kind] = parseKey(item);
    return kind === 'saved' || kind === 'global';
  }, []);

  const tabs = useMemo<PickerTab<AddVisualKey>[]>(() => {
    const list: PickerTab<AddVisualKey>[] = [
      {
        key: FAVORITES_TAB_KEY,
        label: t('pickerTabFavorites'),
        items: favoriteItems,
        emptyState: favoritesLoaded ? undefined : <Loader label={t('loading')} />,
      },
    ];
    if (aiEffectsEnabled) {
      list.push({
        key: SAVED_CATEGORY_KEY,
        label: t('pickerCategorySavedEffects'),
        items: savedEffects.map((e) => savedEffectVisualKey(e.id)),
      });
    }
    list.push({
      key: SPECTRUM_CATEGORY_KEY,
      label: t('pickerCategorySpectrum'),
      items: spectrumStyleList.map((style) => spectrumVisualKey(style)),
    });
    // Independent of category — an adminOnly effect with no category at all (e.g. testeffect,
    // audiofields, renderdiagnostics) must still land in the admin tab, not silently vanish from
    // the per-category loop below.
    const adminEffects = effectNames
      .filter((name) => effectLayerPreviewData[name]?.adminOnly)
      .map((name) => effectVisualKey(name));
    for (const category of EFFECT_CATEGORY_ORDER) {
      const primary: AddVisualKey[] = [];
      for (const name of effectNames) {
        if (effectLayerPreviewData[name]?.adminOnly) continue;
        if (getEffectCategory(name) !== category) continue;
        primary.push(effectVisualKey(name));
      }
      // Global (admin-authored) AI effects stay blended into their declared category, same as a
      // hand-written effect of that category — only the card rendering (badge/static thumbnail)
      // marks them as AI now, not their placement (see CLAUDE.md).
      for (const e of globalEffects) {
        if (e.category === category) primary.push(globalEffectVisualKey(e.id));
      }
      if (primary.length === 0) continue;
      list.push({
        key: category,
        label: EFFECT_CATEGORY_LABELS[category][lang],
        items: primary,
      });
    }
    list.push({
      key: THREE_D_CATEGORY_KEY,
      label: t('pickerCategory3d'),
      items: threeDEffectNames.map((name) => threeDVisualKey(name)),
    });
    // Own tab regardless of each effect's category — only non-empty (and thus only present at
    // all) for admins, since effectNames already excludes adminOnly names for everyone else.
    if (adminEffects.length > 0) {
      list.push({
        key: ADMIN_EFFECTS_CATEGORY_KEY,
        label: t('pickerAdminEffectsSection'),
        items: adminEffects,
      });
    }
    return list;
  }, [favoriteItems, favoritesLoaded, aiEffectsEnabled, savedEffects, spectrumStyleList, effectNames, effectLayerPreviewData, globalEffects, lang, t]);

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
      tabs={tabs}
      defaultTabKey={FAVORITES_TAB_KEY}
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
        // This grid renders at VISUAL_PREVIEW_W/H (854x480) then downscales to a ~180x100 card —
        // __previewMode tells effects with a fixed simulation grid (GridBurst/GridShards) they can
        // cut their cell/shard density without any visible loss at that final display size, instead
        // of paying full production-resolution cost for a single hovered card in a modal that's
        // otherwise carefully throttled (see VisualPickerPreviewCanvas.tsx).
        const inst = createEffectInstance(name, `add-visual-picker:${item}`);
        const imageParamKey = firstImageParamKey(getEffectSchema(name));
        const withDemoCover = (params?: Record<string, unknown>) => (
          imageParamKey ? { ...params, [imageParamKey]: DEMO_COVER_IMAGE_URL } : params
        );
        return {
          draw: (ctx, data, w, h, palette, params) => inst.draw(ctx, data, w, h, palette, { ...withDemoCover(params), __previewMode: true }),
          warmUp: inst.warmUp ? (params) => inst.warmUp!(withDemoCover(params)) : undefined,
          dispose: inst.dispose?.bind(inst),
        };
      }}
      sensitivity={(item) => (parseKey(item)[0] === 'spectrum' ? 6 : undefined)}
      isFavorite={(item) => favoriteKeySet.has(item)}
      onToggleFavorite={toggleFavorite}
      favoriteTitle={(item) => (favoriteKeySet.has(item) ? t('pickerFavoriteRemove') : t('pickerFavoriteAdd'))}
      isStaticThumbnailItem={isAiSourced}
      getThumbnailUrl={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'saved') return savedEffects.find((e) => e.id === name)?.thumbnailUrl;
        if (kind === 'global') return globalEffects.find((e) => e.id === name)?.thumbnailUrl;
        return undefined;
      }}
      badgeForItem={(item) => (isAiSourced(item) ? <Sparkles size={10} /> : undefined)}
      badgeTitle={t('pickerAiBadgeTooltip')}
      searchPlaceholder={t('pickerSearchPlaceholder')}
      searchNoResultsLabel={t('pickerSearchNoResults')}
    />
  );
}
