import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import TextLayerEditor from './TextLayerEditor.js';
import ImageLayerEditor from './ImageLayerEditor.js';
import ShapeLayerEditor from './ShapeLayerEditor.js';
import EffectLayerEditor from './EffectLayerEditor.js';
import SpectrumLayerEditor from './SpectrumLayerEditor.js';

type ResolvedLayerType = 'text' | 'image' | 'shape' | 'effect' | 'spectrum';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  defaultShapeSize: number;
  shapeAspectLocked: boolean;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  imageFitOptions: Array<{ value: string; label: string }>;
  showImageCompressedNote?: boolean;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  onOpenSpectrumPicker: () => void;
  onOpenEffectPicker: () => void;
  onToggleShapeAspectLock: (checked: boolean) => void;
  onShapeSizeChange: (dimension: 'width' | 'height', value: number) => void;
  onShapeSizeReset: (dimension: 'width' | 'height') => void;
  FontSelectComponent: (props: { value: string; onChange: (family: string) => void }) => React.ReactNode;
}

export default function LayerTypeEditor(props: Props) {
  const {
    activeLayer,
    lang,
    t,
    defaultShapeSize,
    shapeAspectLocked,
    effectLayerPreviewData,
    spectrumStylePreviewData,
    imageFitOptions,
    showImageCompressedNote = false,
    onLayerChange,
    onImageFileInputChange,
    onOpenSpectrumPicker,
    onOpenEffectPicker,
    onToggleShapeAspectLock,
    onShapeSizeChange,
    onShapeSizeReset,
    FontSelectComponent,
  } = props;

  const layerType = (activeLayer.layerType ?? 'effect') as ResolvedLayerType;
  const editors: Record<ResolvedLayerType, React.ReactNode> = {
    text: (
      <TextLayerEditor
        activeLayer={activeLayer}
        t={t}
        onLayerChange={onLayerChange}
        FontSelectComponent={FontSelectComponent}
      />
    ),
    image: (
      <ImageLayerEditor
        activeLayer={activeLayer}
        t={t}
        imageFitOptions={imageFitOptions}
        onLayerChange={onLayerChange}
        onImageFileInputChange={onImageFileInputChange}
        showImageCompressedNote={showImageCompressedNote}
      />
    ),
    shape: (
      <ShapeLayerEditor
        activeLayer={activeLayer}
        t={t}
        defaultShapeSize={defaultShapeSize}
        shapeAspectLocked={shapeAspectLocked}
        onToggleShapeAspectLock={onToggleShapeAspectLock}
        onShapeSizeChange={onShapeSizeChange}
        onShapeSizeReset={onShapeSizeReset}
        onLayerChange={onLayerChange}
      />
    ),
    effect: (
      <EffectLayerEditor
        activeLayer={activeLayer}
        lang={lang}
        t={t}
        effectLayerPreviewData={effectLayerPreviewData}
        onOpenEffectPicker={onOpenEffectPicker}
      />
    ),
    spectrum: (
      <SpectrumLayerEditor
        activeLayer={activeLayer}
        lang={lang}
        t={t}
        spectrumStylePreviewData={spectrumStylePreviewData}
        onOpenSpectrumPicker={onOpenSpectrumPicker}
      />
    ),
  };

  return editors[layerType];
}
