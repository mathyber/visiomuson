import { useRef } from 'react';
import SidebarSection from '../SidebarSection.js';
import { SliderSelect } from '../Sidebar.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import Loader from '../Loader.js';
import ImageClipMaskEditor from './ImageClipMaskEditor.js';
import { Upload } from 'lucide-react';

const IMAGE_FIT_OPTIONS = [
  { value: 'contain', labelKey: 'fitContain' },
  { value: 'cover', labelKey: 'fitCover' },
  { value: 'fill', labelKey: 'fitFill' },
  { value: 'none', labelKey: 'fitNone' },
] as const;

interface Props {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  showImageCompressedNote?: boolean;
  isImageProcessing?: boolean;
}

export default function ImageLayerEditor({
  activeLayer,
  onLayerChange,
  onImageFileInputChange,
  showImageCompressedNote = false,
  isImageProcessing = false,
}: Props) {
  const { t } = useT();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        id={`img-upload-${activeLayer.id}`}
        style={{ display: 'none' }}
        onChange={onImageFileInputChange}
      />
      <button
        type="button"
        className="btn-full"
        disabled={isImageProcessing}
        onClick={() => fileInputRef.current?.click()}
      >
        {isImageProcessing
          ? <Loader compact label={t('loading')} />
          : <>
            <Upload size={13}/>
            {t('uploadImage')}
            </>}
      </button>
      {showImageCompressedNote && <div className="image-compress-note">{t('imageCompressed')}</div>}
      <SidebarSection title={t('imageDisplay')}>
        <SliderSelect
          label={t('imageFit')}
          value={activeLayer.fit ?? 'contain'}
          onChange={(value) => onLayerChange(activeLayer.id, { fit: value as Layer['fit'] })}
          options={IMAGE_FIT_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
        />
      </SidebarSection>
      <ImageClipMaskEditor activeLayer={activeLayer} onLayerChange={onLayerChange} />
    </>
  );
}
