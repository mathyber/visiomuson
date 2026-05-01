import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import { DEFAULT_SPECTRUM_STYLE } from '@shared/spectrum/registry.js';

interface Props {
  activeLayer: Layer;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onOpenSpectrumPicker: () => void;
}

export default function SpectrumLayerEditor({
  activeLayer,
  spectrumStylePreviewData,
  onOpenSpectrumPicker,
}: Props) {
  const { t, lang } = useT();
  return (
    <LayerPickerTriggerButton
      icon={spectrumStylePreviewData[activeLayer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.icon ?? '?'}
      label={spectrumStylePreviewData[activeLayer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE]?.label[lang] ?? t('spectrumLayer')}
      onClick={onOpenSpectrumPicker}
    />
  );
}
