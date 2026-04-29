import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';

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
      icon={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.icon ?? '?'}
      label={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.label[lang] ?? t('spectrumLayer')}
      onClick={onOpenSpectrumPicker}
    />
  );
}
