import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  effectLayerPreviewData: EffectLayerPreviewData;
  onOpenEffectPicker: () => void;
}

export default function EffectLayerEditor({
  activeLayer,
  lang,
  t,
  effectLayerPreviewData,
  onOpenEffectPicker,
}: Props) {
  return (
    <LayerPickerTriggerButton
      icon={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.icon ?? '?'}
      label={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.label[lang] ?? t('effectLayer')}
      onClick={onOpenEffectPicker}
    />
  );
}
