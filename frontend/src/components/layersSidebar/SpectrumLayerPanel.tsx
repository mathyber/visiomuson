import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import SpectrumLayerEditor from './SpectrumLayerEditor.js';
import SpectrumPickerModal from '../SpectrumPickerModal.js';
import { SpectrumCommonSection, SpectrumParamsSection } from './LayerDynamicSections.js';
import { getSpectrumDefaults, getSpectrumStyleCommonDefaults, spectrumStyles } from '@shared/spectrum/registry.js';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  commonProps: LayerCommonProps;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function SpectrumLayerPanel({ activeLayer, lang, t, commonProps, spectrumStylePreviewData, onLayerChange }: Props) {
  const [open, setOpen] = useState(false);
  const sections: React.ReactNode[] = [
    <SpectrumCommonSection key="spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumCommon: params })} />,
    <SpectrumParamsSection key="spectrum-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumParams: params })} />,
  ];

  return (
    <>
      <LayerEditorFrame
        specific={<SpectrumLayerEditor activeLayer={activeLayer} lang={lang} t={t} spectrumStylePreviewData={spectrumStylePreviewData} onOpenSpectrumPicker={() => setOpen(true)} />}
        sections={sections}
        commonProps={commonProps}
      />
      {open && (
        <SpectrumPickerModal
          current={activeLayer.spectrumStyle ?? 'bars'}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          spectrumStyles={spectrumStyles}
          onSelect={style => onLayerChange(activeLayer.id, {
            spectrumStyle: style,
            spectrumCommon: getSpectrumStyleCommonDefaults(style),
            spectrumParams: getSpectrumDefaults(style),
          })}
          onClose={() => setOpen(false)}
          spectrumPreviewData={spectrumStylePreviewData}
        />
      )}
    </>
  );
}
