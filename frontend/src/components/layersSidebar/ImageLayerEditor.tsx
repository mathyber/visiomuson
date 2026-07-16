import { useRef } from 'react';
import SidebarSection from '../SidebarSection.js';
import { SliderSelect } from '../Sidebar.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import Loader from '../Loader.js';
import ImageClipMaskEditor from './ImageClipMaskEditor.js';
import { Upload, Scissors } from 'lucide-react';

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
  onOpenBgEditor?: () => void;
}

export default function ImageLayerEditor({
  activeLayer,
  onLayerChange,
  onImageFileInputChange,
  showImageCompressedNote = false,
  isImageProcessing = false,
  onOpenBgEditor,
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
      <div className="image-upload-row">
        <button
          type="button"
          className="btn-full"
          disabled={isImageProcessing}
          onClick={() => fileInputRef.current?.click()}
        >
          {isImageProcessing
            ? <Loader compact label={t('loading')} />
            : <><Upload size={13}/>{t('uploadImage')}</>}
        </button>
        {onOpenBgEditor && (
          <button
            type="button"
            className="btn-icon"
            disabled={isImageProcessing}
            onClick={onOpenBgEditor}
            title={t('bgEditorTitle')}
          >
            <Scissors size={13} />
          </button>
        )}
      </div>
      {showImageCompressedNote && <div className="image-compress-note">{t('imageCompressed')}</div>}
      <SidebarSection title={t('imageDisplay')}>
        <SliderSelect
          label={t('imageFit')}
          value={(activeLayer.imageParams?.fit as string | undefined) ?? 'contain'}
          onChange={(value) => onLayerChange(activeLayer.id, { imageParams: { ...activeLayer.imageParams, fit: value } })}
          options={IMAGE_FIT_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
        />
      </SidebarSection>
      <ImageClipMaskEditor activeLayer={activeLayer} onLayerChange={onLayerChange} />
    </>
  );
}
