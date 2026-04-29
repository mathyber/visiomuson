import { AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import ToggleSwitch from '../ToggleSwitch.js';
import { SliderRange, SliderSelect } from '../Sidebar.js';
import LayerPickerTriggerButton from './LayerPickerTriggerButton.js';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  effectLayerPreviewData: EffectLayerPreviewData;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  imageFitOptions: Array<{ value: string; label: string }>;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onImageFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  showImageCompressedNote?: boolean;
  onOpenSpectrumPicker: () => void;
  onOpenEffectPicker: () => void;
  FontSelectComponent: (props: { value: string; onChange: (family: string) => void }) => React.ReactNode;
}

export default function LayerSpecificEditor({
  activeLayer,
  lang,
  t,
  effectLayerPreviewData,
  spectrumStylePreviewData,
  imageFitOptions,
  onLayerChange,
  onImageFileInputChange,
  showImageCompressedNote = false,
  onOpenSpectrumPicker,
  onOpenEffectPicker,
  FontSelectComponent,
}: Props) {
  if (activeLayer.layerType === 'text') {
    return (
      <>
        <textarea rows={3} placeholder={t('textContent')} value={activeLayer.text ?? ''}
          onChange={e => onLayerChange(activeLayer.id, { text: e.target.value })}
          className="sb-textarea"
        />
        <SidebarSection title={t('textStyle')}>
          <div className="sb-slider-row">
            <span className="sb-slider-label"><span>{t('textFont')}</span></span>
            {FontSelectComponent({ value: activeLayer.fontFamily ?? 'Arial', onChange: v => onLayerChange(activeLayer.id, { fontFamily: v }) })}
          </div>
          <div className="sb-slider-row">
            <span className="sb-slider-label">
              <span>{t('textSize')}</span>
              <span>{activeLayer.fontSize ?? 64}px</span>
            </span>
            <input type="range" min="8" max="300" step="1" value={activeLayer.fontSize ?? 64}
              onChange={e => onLayerChange(activeLayer.id, { fontSize: parseInt(e.target.value) })}
            />
          </div>
          <div className="sb-row">
            <button className={`btn-full btn-format${activeLayer.fontWeight === 'bold' ? ' active' : ''}`}
              title={t('textBold')} style={{ fontWeight: 'bold' }}
              onClick={() => onLayerChange(activeLayer.id, { fontWeight: activeLayer.fontWeight === 'bold' ? 'normal' : 'bold' })}
            >B</button>
            <button className={`btn-full btn-format${activeLayer.fontStyle === 'italic' ? ' active' : ''}`}
              title={t('textItalic')} style={{ fontStyle: 'italic' }}
              onClick={() => onLayerChange(activeLayer.id, { fontStyle: activeLayer.fontStyle === 'italic' ? 'normal' : 'italic' })}
            >I</button>
            <button className={`btn-full btn-format${activeLayer.textDecoration === 'underline' ? ' active' : ''}`}
              title={t('textUnderline')} style={{ textDecoration: 'underline' }}
              onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'underline' ? 'none' : 'underline' })}
            >U</button>
            <button className={`btn-full btn-format${activeLayer.textDecoration === 'line-through' ? ' active' : ''}`}
              title={t('textStrikethrough')} style={{ textDecoration: 'line-through' }}
              onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'line-through' ? 'none' : 'line-through' })}
            >S</button>
            <input type="color" value={activeLayer.textColor ?? '#ffffff'}
              onChange={e => onLayerChange(activeLayer.id, { textColor: e.target.value })}
              title={t('textColor')} className="sb-color-input" style={{ flex: 1 }}
            />
          </div>
          <div className="sb-row">
            {(['left', 'center', 'right'] as const).map(align => (
              <button key={align} className={`btn-full${(activeLayer.textAlign ?? 'center') === align ? ' active' : ''}`}
                title={align} onClick={() => onLayerChange(activeLayer.id, { textAlign: align })}
              >
                {align === 'left' ? <AlignLeft size={14} /> : align === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
              </button>
            ))}
          </div>
        </SidebarSection>
        <SidebarSection title={t('textStroke')}>
          <div className="sb-row">
            <span className="sb-slider-label sb-slider-label--full"><span>{t('textStroke')}</span></span>
            <ToggleSwitch checked={!!activeLayer.textStrokeEnabled} onChange={v => onLayerChange(activeLayer.id, { textStrokeEnabled: v })} />
          </div>
          {activeLayer.textStrokeEnabled && (
            <>
              <div className="sb-row">
                <span className="sb-slider-label sb-slider-label--full">{t('textStrokeColor')}</span>
                <input type="color" value={activeLayer.textStrokeColor ?? '#000000'}
                  onChange={e => onLayerChange(activeLayer.id, { textStrokeColor: e.target.value })}
                  title={t('textStrokeColor')} className="sb-color-input" style={{ width: 48 }}
                />
              </div>
              <div className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{t('textStrokeOpacity')}</span>
                  <span>{Math.round((activeLayer.textStrokeOpacity ?? 1) * 100)}%</span>
                </span>
                <input type="range" min="0" max="1" step="0.05" value={activeLayer.textStrokeOpacity ?? 1}
                  onChange={e => onLayerChange(activeLayer.id, { textStrokeOpacity: parseFloat(e.target.value) })}
                />
              </div>
              <div className="sb-slider-row">
                <span className="sb-slider-label">
                  <span>{t('textStrokeWidth')}</span>
                  <span>{activeLayer.textStrokeWidth ?? 3}px</span>
                </span>
                <input type="range" min="1" max="30" step="1" value={activeLayer.textStrokeWidth ?? 3}
                  onChange={e => onLayerChange(activeLayer.id, { textStrokeWidth: parseInt(e.target.value) })}
                />
              </div>
            </>
          )}
        </SidebarSection>
        <SidebarSection title={t('layerAnimation')}>
          <div className="sb-row">
            <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
            <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
          </div>
          {activeLayer.pulse && (
            <div className="sb-slider-row">
              <span className="sb-slider-label">
                <span>{t('pulseIntensity')}</span>
                <span>{((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%</span>
              </span>
              <input type="range" min="0" max="1" step="0.05" value={activeLayer.pulseIntensity ?? 0.3}
                onChange={e => onLayerChange(activeLayer.id, { pulseIntensity: parseFloat(e.target.value) })}
              />
            </div>
          )}
        </SidebarSection>
      </>
    );
  }

  if (activeLayer.layerType === 'image') {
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
          <SliderSelect label={t('imageFit')} value={activeLayer.fit ?? 'contain'}
            onChange={(value) => onLayerChange(activeLayer.id, { fit: value as Layer['fit'] })}
            options={imageFitOptions.map(o => ({ value: o.value, label: o.label }))}
          />
        </SidebarSection>
        <SidebarSection title={t('layerAnimation')}>
          <div className="sb-row">
            <span className="sb-slider-label sb-slider-label--full"><span>{t('imagePulse')}</span></span>
            <ToggleSwitch checked={!!activeLayer.pulse} onChange={v => onLayerChange(activeLayer.id, { pulse: v })} />
          </div>
          {activeLayer.pulse && (
            <SliderRange label={t('pulseIntensity')}
              valueDisplay={`${((activeLayer.pulseIntensity ?? 0.3) * 100).toFixed(0)}%`}
              min={0} max={1} step={0.05} value={activeLayer.pulseIntensity ?? 0.3}
              onChange={(value) => onLayerChange(activeLayer.id, { pulseIntensity: value })}
            />
          )}
        </SidebarSection>
      </>
    );
  }

  if (activeLayer.layerType === 'spectrum') {
    return (
      <LayerPickerTriggerButton
        icon={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.icon ?? '?'}
        label={spectrumStylePreviewData[activeLayer.spectrumStyle ?? 'bars']?.label[lang] ?? t('spectrumLayer')}
        onClick={onOpenSpectrumPicker}
      />
    );
  }

  return (
    <LayerPickerTriggerButton
      icon={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.icon ?? '?'}
      label={effectLayerPreviewData[activeLayer.effect ?? 'waveform']?.label[lang] ?? t('effectLayer')}
      onClick={onOpenEffectPicker}
    />
  );
}
