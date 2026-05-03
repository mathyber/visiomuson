import { createSpectrumRenderer, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { useT } from '../i18n/index.js';
import type { PickerPreviewData } from './VisualPickerModal.js';
import VisualPickerModal from './VisualPickerModal.js';

export type SpectrumStylePreviewData = PickerPreviewData<SpectrumStyle>;

interface Props {
  current: SpectrumStyle;
  paletteName: string;
  customPalette?: string[];
  spectrumStyles: SpectrumStyle[];
  onSelect: (style: SpectrumStyle) => void;
  onClose: () => void;
  spectrumPreviewData: SpectrumStylePreviewData;
}

export default function SpectrumPickerModal({
  current,
  paletteName,
  customPalette,
  spectrumStyles,
  onSelect,
  onClose,
  spectrumPreviewData,
}: Props) {
  const { t, lang } = useT();
  return (
    <VisualPickerModal
      title={t('chooseSpectrumStyle')}
      current={current}
      paletteName={paletteName}
      customPalette={customPalette}
      items={spectrumStyles}
      onSelect={onSelect}
      onClose={onClose}
      previewData={spectrumPreviewData}
      lang={lang}
      createRenderer={createSpectrumRenderer}
      sensitivity={6}
    />
  );
}
