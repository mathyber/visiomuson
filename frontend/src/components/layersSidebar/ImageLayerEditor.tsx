import { useRef } from 'react';
import SidebarSection from '../SidebarSection.js';
import { SliderSelect, SliderRange } from '../Sidebar.js';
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
  onRemoveBackground?: () => Promise<void>;
  isRemovingBackground?: boolean;
  removeBgStatusText?: string;
  bgThreshold?: number;
  onBgThresholdChange?: (v: number) => void;
}

export default function ImageLayerEditor({
  activeLayer,
  onLayerChange,
  onImageFileInputChange,
  showImageCompressedNote = false,
  isImageProcessing = false,
  onRemoveBackground,
  isRemovingBackground = false,
  removeBgStatusText,
  bgThreshold = 0.5,
  onBgThresholdChange,
}: Props) {
  const { t } = useT();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const anyBusy = isImageProcessing || isRemovingBackground;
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
          disabled={anyBusy}
          onClick={() => fileInputRef.current?.click()}
        >
          {isImageProcessing
            ? <Loader compact label={t('loading')} />
            : <><Upload size={13}/>{t('uploadImage')}</>}
        </button>
        {activeLayer.imageDataUrl && onRemoveBackground && (
          <button
            type="button"
            className="btn-icon"
            disabled={anyBusy}
            onClick={onRemoveBackground}
            title={t('removeBgTooltip')}
          >
            {isRemovingBackground
              ? <span className="loader-spinner" />
              : <Scissors size={13} />}
          </button>
        )}
      </div>
      {activeLayer.imageDataUrl && onRemoveBackground && onBgThresholdChange && (
        <SliderRange
          label={t('bgRemoveThreshold')}
          valueDisplay={`${Math.round(bgThreshold * 100)}%`}
          min={5} max={95} step={5}
          value={Math.round(bgThreshold * 100)}
          onChange={(v) => onBgThresholdChange(v / 100)}
        />
      )}
      {removeBgStatusText && <div className="image-bg-status">{removeBgStatusText}</div>}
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
