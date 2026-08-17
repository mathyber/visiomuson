import { useMemo } from 'react';
import {
  createEffectInstance,
  EFFECT_CATEGORY_LABELS,
  EFFECT_CATEGORY_ORDER,
  getEffectCategory,
  getEffectNamesForRole,
  type EffectName,
} from '@shared/effects/registry.js';
import { createSpectrumRenderer, spectrumStylesForPicker, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { threeDEffectNames, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import { useT } from '../i18n/index.js';
import type { EffectLayerPreviewData } from './Sidebar.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import type { ThreeDEffectPreviewData } from './threeDPreviewData.js';
import { ThreeDPreviewRenderer } from '../visualizer/threeDPreviewRenderer.js';
import VisualPickerModal, { type PickerPreviewData } from './VisualPickerModal.js';

export type AddVisualKey = `effect:${EffectName}` | `spectrum:${SpectrumStyle}` | `3d:${ThreeDEffectName}`;

export function effectVisualKey(name: EffectName): AddVisualKey {
  return `effect:${name}`;
}

export function spectrumVisualKey(style: SpectrumStyle): AddVisualKey {
  return `spectrum:${style}`;
}

export function threeDVisualKey(name: ThreeDEffectName): AddVisualKey {
  return `3d:${name}`;
}

const SPECTRUM_CATEGORY_KEY = '__spectrumLayer';
const THREE_D_CATEGORY_KEY = '__threeDLayer';

function parseKey(item: AddVisualKey): ['effect', EffectName] | ['spectrum', SpectrumStyle] | ['3d', ThreeDEffectName] {
  const sep = item.indexOf(':');
  const kind = item.slice(0, sep) as 'effect' | 'spectrum' | '3d';
  const name = item.slice(sep + 1);
  if (kind === 'spectrum') return ['spectrum', name as SpectrumStyle];
  if (kind === '3d') return ['3d', name as ThreeDEffectName];
  return ['effect', name as EffectName];
}

interface Props {
  userRole: 'user' | 'admin';
  /** Preselects a card, e.g. when reopening this modal from an existing effect/spectrum/3d layer's editor. */
  current?: AddVisualKey;
  paletteName: string;
  customPalette?: string[];
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  threeDEffectPreviewData: ThreeDEffectPreviewData;
  onSelectEffect: (name: EffectName) => void;
  onSelectSpectrum: (style: SpectrumStyle) => void;
  onSelect3d: (name: ThreeDEffectName) => void;
  onClose: () => void;
}

export default function AddVisualLayerModal({
  userRole,
  current,
  paletteName,
  customPalette,
  effectLayerPreviewData,
  spectrumStylePreviewData,
  threeDEffectPreviewData,
  onSelectEffect,
  onSelectSpectrum,
  onSelect3d,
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

  const items = useMemo<AddVisualKey[]>(() => [
    ...spectrumStyleList.map((style) => `spectrum:${style}` as const),
    ...effectNames.map((name) => `effect:${name}` as const),
    ...threeDEffectNames.map((name) => `3d:${name}` as const),
  ], [spectrumStyleList, effectNames]);

  const previewData = useMemo<PickerPreviewData<AddVisualKey>>(() => {
    const entries = [
      ...spectrumStyleList.map((style) => [`spectrum:${style}` as const, spectrumStylePreviewData[style]] as const),
      ...effectNames.map((name) => [`effect:${name}` as const, effectLayerPreviewData[name]] as const),
      ...threeDEffectNames.map((name) => [`3d:${name}` as const, threeDEffectPreviewData[name]] as const),
    ];
    return Object.fromEntries(entries) as PickerPreviewData<AddVisualKey>;
  }, [spectrumStyleList, effectNames, spectrumStylePreviewData, effectLayerPreviewData, threeDEffectPreviewData]);

  return (
    <VisualPickerModal
      title={t('chooseVisualLayer')}
      current={current}
      paletteName={paletteName}
      customPalette={customPalette}
      items={items}
      onSelect={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'spectrum') onSelectSpectrum(name);
        else if (kind === '3d') onSelect3d(name);
        else onSelectEffect(name);
      }}
      onClose={onClose}
      previewData={previewData}
      lang={lang}
      createRenderer={(item) => {
        const [kind, name] = parseKey(item);
        if (kind === 'spectrum') return createSpectrumRenderer(name);
        if (kind === '3d') return new ThreeDPreviewRenderer(name);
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
        return getEffectCategory(name);
      }}
      categoryOrder={[SPECTRUM_CATEGORY_KEY, ...EFFECT_CATEGORY_ORDER, THREE_D_CATEGORY_KEY]}
      categoryLabel={(key) => {
        if (key === SPECTRUM_CATEGORY_KEY) return t('pickerCategorySpectrum');
        if (key === THREE_D_CATEGORY_KEY) return t('pickerCategory3d');
        return EFFECT_CATEGORY_LABELS[key as keyof typeof EFFECT_CATEGORY_LABELS]?.[lang] ?? key;
      }}
    />
  );
}
