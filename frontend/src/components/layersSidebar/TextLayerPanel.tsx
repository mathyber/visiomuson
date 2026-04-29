import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import TextLayerEditor from './TextLayerEditor.js';

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function TextLayerPanel({ activeLayer, commonProps, onLayerChange }: Props) {
  return (
    <LayerEditorFrame
      specific={<TextLayerEditor activeLayer={activeLayer} onLayerChange={onLayerChange} />}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
