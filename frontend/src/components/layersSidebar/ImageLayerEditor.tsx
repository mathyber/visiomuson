import { useRef } from 'react';
import SidebarSection from '../SidebarSection.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { SliderRange, SliderSelect } from '../Sidebar.js';
import { useT } from '../../i18n/index.js';
import type { Layer } from '../../api/client.js';
import Loader from '../Loader.js';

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
      {activeLayer.imageDataUrl && (
        <div className="sb-image-preview-wrap">
          <img src={activeLayer.imageDataUrl} alt={activeLayer.imageName ?? ''} className="sb-image-preview" />
        </div>
      )}
      <button
        type="button"
        className="btn-full sb-upload-label"
        disabled={isImageProcessing}
        onClick={() => fileInputRef.current?.click()}
      >
        {isImageProcessing
          ? <Loader compact label={t('loading')} />
          : (activeLayer.imageName ?? t('uploadImage'))}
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
      <SidebarSection title={t('layerAnimation')}>
        <div className="sb-row">
          <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
          <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
        </div>
        {activeLayer.pulse && (
          <SliderRange
            label={t('pulseIntensity')}
            valueDisplay={`${((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%`}
            min={0}
            max={1}
            step={0.05}
            value={activeLayer.pulseIntensity ?? 0.3}
            onChange={(value) => onLayerChange(activeLayer.id, { pulseIntensity: value })}
          />
        )}
      </SidebarSection>
    </>
  );
}
