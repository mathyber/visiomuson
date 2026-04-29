import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onOpenSpectrumPicker: () => void;
}

export default function SpectrumLayerEditor({
  activeLayer,
  lang,
  t,
  spectrumStylePreviewData,
  onOpenSpectrumPicker,
}: Props) {
  return (
    <LayerPickerTriggerButton
      icon={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.icon ?? '?'}
      label={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.label[lang] ?? t('spectrumLayer')}
      onClick={onOpenSpectrumPicker}
    />
  );
}
