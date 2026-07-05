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
import { useT } from '../i18n/index.js';
import type { EffectLayerPreviewData } from './Sidebar.js';
import type { SpectrumStylePreviewData } from './SpectrumPickerModal.js';
import VisualPickerModal, { type PickerPreviewData } from './VisualPickerModal.js';

export type AddVisualKey = `effect:${EffectName}` | `spectrum:${SpectrumStyle}`;

export function effectVisualKey(name: EffectName): AddVisualKey {
  return `effect:${name}`;
}

export function spectrumVisualKey(style: SpectrumStyle): AddVisualKey {
  return `spectrum:${style}`;
}

const SPECTRUM_CATEGORY_KEY = '__spectrumLayer';

function parseKey(item: AddVisualKey): ['effect', EffectName] | ['spectrum', SpectrumStyle] {
  const sep = item.indexOf(':');
  const kind = item.slice(0, sep) as 'effect' | 'spectrum';
  const name = item.slice(sep + 1);
  return kind === 'spectrum' ? ['spectrum', name as SpectrumStyle] : ['effect', name as EffectName];
}

interface Props {
  userRole: 'user' | 'admin';
  /** Preselects a card, e.g. when reopening this modal from an existing effect/spectrum layer's editor. */
  current?: AddVisualKey;
  paletteName: string;
  customPalette?: string[];
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onSelectEffect: (name: EffectName) => void;
  onSelectSpectrum: (style: SpectrumStyle) => void;
  onClose: () => void;
}

export default function AddVisualLayerModal({
  userRole,
  current,
  paletteName,
  customPalette,
  effectLayerPreviewData,
  spectrumStylePreviewData,
  onSelectEffect,
  onSelectSpectrum,
  onClose,
}: Props) {
  const { t, lang } = useT();

  const effectNames = useMemo(() => getEffectNamesForRole(userRole), [userRole]);
  const spectrumStyleList = useMemo(() => spectrumStylesForPicker(), []);

  const items = useMemo<AddVisualKey[]>(() => [
    ...spectrumStyleList.map((style) => `spectrum:${style}` as const),
    ...effectNames.map((name) => `effect:${name}` as const),
  ], [spectrumStyleList, effectNames]);

  const previewData = useMemo<PickerPreviewData<AddVisualKey>>(() => {
    const entries = [
      ...spectrumStyleList.map((style) => [`spectrum:${style}` as const, spectrumStylePreviewData[style]] as const),
      ...effectNames.map((name) => [`effect:${name}` as const, effectLayerPreviewData[name]] as const),
    ];
    return Object.fromEntries(entries) as PickerPreviewData<AddVisualKey>;
  }, [spectrumStyleList, effectNames, spectrumStylePreviewData, effectLayerPreviewData]);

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
        else onSelectEffect(name);
      }}
      onClose={onClose}
      previewData={previewData}
      lang={lang}
      createRenderer={(item) => {
        const [kind, name] = parseKey(item);
        return kind === 'spectrum'
          ? createSpectrumRenderer(name)
          : createEffectInstance(name, `add-visual-picker:${item}`);
      }}
      isSecondaryItem={(item) => {
        const [kind, name] = parseKey(item);
        return kind === 'effect' && effectLayerPreviewData[name]?.adminOnly === true;
      }}
      secondarySectionTitle={lang === 'ru' ? 'Админские эффекты' : 'Admin effects'}
      sensitivity={(item) => (parseKey(item)[0] === 'spectrum' ? 6 : undefined)}
      getCategory={(item) => {
        const [kind, name] = parseKey(item);
        return kind === 'spectrum' ? SPECTRUM_CATEGORY_KEY : getEffectCategory(name);
      }}
      categoryOrder={[SPECTRUM_CATEGORY_KEY, ...EFFECT_CATEGORY_ORDER]}
      categoryLabel={(key) => key === SPECTRUM_CATEGORY_KEY
        ? (lang === 'ru' ? 'Спектр' : 'Spectrum')
        : (EFFECT_CATEGORY_LABELS[key as keyof typeof EFFECT_CATEGORY_LABELS]?.[lang] ?? key)}
    />
  );
}
