import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ShapeLayerEditor from './ShapeLayerEditor.js';

interface Props {
  activeLayer: Layer;
  commonProps: LayerCommonProps;
  shapeAspectLocked: boolean;
  onToggleShapeAspectLock: (checked: boolean) => void;
  onShapeSizeChange: (dimension: 'width' | 'height', value: number) => void;
  onShapeSizeReset: (dimension: 'width' | 'height') => void;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function ShapeLayerPanel({
  activeLayer, commonProps, shapeAspectLocked, onToggleShapeAspectLock, onShapeSizeChange, onShapeSizeReset, onLayerChange,
}: Props) {
  return (
    <LayerEditorFrame
      specific={(
        <ShapeLayerEditor
          activeLayer={activeLayer}
          shapeAspectLocked={shapeAspectLocked}
          onToggleShapeAspectLock={onToggleShapeAspectLock}
          onShapeSizeChange={onShapeSizeChange}
          onShapeSizeReset={onShapeSizeReset}
          onLayerChange={onLayerChange}
        />
      )}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
