import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import SubtitleLayerEditor from './SubtitleLayerEditor.js';

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  duration: number;
  timelineMode: boolean;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function SubtitleLayerPanel({ activeLayer, commonProps, duration, timelineMode, onLayerChange }: Props) {
  return (
    <LayerEditorFrame
      specific={<SubtitleLayerEditor activeLayer={activeLayer} duration={duration} timelineMode={timelineMode} onLayerChange={onLayerChange} />}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
