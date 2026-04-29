import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import TextLayerEditor from './TextLayerEditor.js';

interface Props {
  activeLayer: Layer;
  t: (key: any) => string;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  FontSelectComponent: (props: { value: string; onChange: (family: string) => void }) => React.ReactNode;
}

export default function TextLayerPanel({ activeLayer, t, commonProps, onLayerChange, FontSelectComponent }: Props) {
  return (
    <LayerEditorFrame
      specific={<TextLayerEditor activeLayer={activeLayer} t={t} onLayerChange={onLayerChange} FontSelectComponent={FontSelectComponent} />}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
