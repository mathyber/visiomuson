import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import ImageLayerEditor from './ImageLayerEditor.js';

interface Props {
  activeLayer: Layer;
  t: (key: any) => string;
  commonProps: LayerCommonProps;
  imageFitOptions: Array<{ value: string; label: string }>;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  showImageCompressedNote?: boolean;
}

export default function ImageLayerPanel({
  activeLayer, t, commonProps, imageFitOptions, onLayerChange, onImageFileInputChange, showImageCompressedNote = false,
}: Props) {
  return (
    <LayerEditorFrame
      specific={(
        <ImageLayerEditor
          activeLayer={activeLayer}
          t={t}
          imageFitOptions={imageFitOptions}
          onLayerChange={onLayerChange}
          onImageFileInputChange={onImageFileInputChange}
          showImageCompressedNote={showImageCompressedNote}
        />
      )}
      sections={[]}
      commonProps={commonProps}
    />
  );
}
