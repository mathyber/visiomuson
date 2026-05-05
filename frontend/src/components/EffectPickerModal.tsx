import { createEffectInstance, type EffectName } from '@shared/effects/registry.js';
import { useT } from '../i18n/index.js';
import type { EffectLayerPreviewData } from './Sidebar.js';
import VisualPickerModal from './VisualPickerModal.js';

interface Props {
  current: EffectName;
  paletteName: string;
  customPalette?: string[];
  effectNames: EffectName[];
  onSelect: (name: EffectName) => void;
  onClose: () => void;
  effectLayerPreviewData: EffectLayerPreviewData;
}

export default function EffectPickerModal({
  current,
  paletteName,
  customPalette,
  effectNames,
  onSelect,
  onClose,
  effectLayerPreviewData,
}: Props) {
  const { t, lang } = useT();
  return (
    <VisualPickerModal
      title={t('chooseEffect')}
      current={current}
      paletteName={paletteName}
      customPalette={customPalette}
      items={effectNames}
      onSelect={onSelect}
      onClose={onClose}
      previewData={effectLayerPreviewData}
      lang={lang}
      createRenderer={(name) => createEffectInstance(name, `effect-picker:${String(name)}`)}
      isSecondaryItem={(name) => effectLayerPreviewData[name].adminOnly === true}
      secondarySectionTitle={lang === 'ru' ? 'Админские эффекты' : 'Admin effects'}
    />
  );
}
