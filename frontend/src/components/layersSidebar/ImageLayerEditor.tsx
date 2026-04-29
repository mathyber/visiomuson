import SidebarSection from '../SidebarSection.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { SliderRange, SliderSelect } from '../Sidebar.js';
import type { Layer } from '../../api/client.js';

interface Props {
  activeLayer: Layer;
  t: (key: any) => string;
  imageFitOptions: Array<{ value: string; label: string }>;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  showImageCompressedNote?: boolean;
}

export default function ImageLayerEditor({
  activeLayer,
  t,
  imageFitOptions,
  onLayerChange,
  onImageFileInputChange,
  showImageCompressedNote = false,
}: Props) {
  return (
    <>
      <input type="file" accept="image/*" id={`img-upload-${activeLayer.id}`} style={{ display: 'none' }} onChange={onImageFileInputChange} />
      {activeLayer.imageDataUrl && (
        <div className="sb-image-preview-wrap">
          <img src={activeLayer.imageDataUrl} alt={activeLayer.imageName ?? ''} className="sb-image-preview" />
        </div>
      )}
      <label htmlFor={`img-upload-${activeLayer.id}`} className="btn-full sb-upload-label">
        {activeLayer.imageName ?? t('uploadImage')}
      </label>
      {showImageCompressedNote && <div className="image-compress-note">{t('imageCompressed')}</div>}
      <SidebarSection title={t('imageDisplay')}>
        <SliderSelect
          label={t('imageFit')}
          value={activeLayer.fit ?? 'contain'}
          onChange={(value) => onLayerChange(activeLayer.id, { fit: value as Layer['fit'] })}
          options={imageFitOptions}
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
