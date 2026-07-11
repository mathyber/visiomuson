import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import TextStyleControls from './TextStyleControls.js';

interface Props {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function TextLayerEditor({ activeLayer, onLayerChange }: Props) {
  const { t } = useT();
  return (
    <>
      <textarea rows={3} placeholder={t('textContent')} value={activeLayer.text ?? ''} onChange={e => onLayerChange(activeLayer.id, { text: e.target.value })} className="sb-textarea" />
      <TextStyleControls activeLayer={activeLayer} onLayerChange={onLayerChange} />
    </>
  );
}
