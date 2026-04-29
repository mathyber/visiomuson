import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';

interface Props {
  activeLayer: Layer;
  effectLayerPreviewData: EffectLayerPreviewData;
  onOpenEffectPicker: () => void;
}

export default function EffectLayerEditor({
  activeLayer,
  effectLayerPreviewData,
  onOpenEffectPicker,
}: Props) {
  const { t, lang } = useT();
  return (
    <LayerPickerTriggerButton
      icon={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.icon ?? '?'}
      label={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.label[lang] ?? t('effectLayer')}
      onClick={onOpenEffectPicker}
    />
  );
}
