import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import SpectrumLayerEditor from './SpectrumLayerEditor.js';
import SpectrumPickerModal from '../SpectrumPickerModal.js';
import { SpectrumCommonSection, SpectrumParamsSection } from './LayerDynamicSections.js';
import SpectrumPresetExportSection from './SpectrumPresetExportSection.js';
import { DEFAULT_SPECTRUM_STYLE, getSpectrumDefaults, getSpectrumStyleCommonDefaults, spectrumStylesForPicker } from '@shared/spectrum/registry.js';

interface Props {
  activeLayer: Layer;
  userRole: 'user' | 'admin';
  commonProps: LayerCommonProps;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function SpectrumLayerPanel({ activeLayer, userRole, commonProps, spectrumStylePreviewData, onLayerChange }: Props) {
  const [open, setOpen] = useState(false);
  const sections: React.ReactNode[] = [
    userRole === 'admin' ? <SpectrumPresetExportSection key="spectrum-preset-export" activeLayer={activeLayer} /> : null,
    <SpectrumCommonSection key="spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumCommon: params })} />,
    <SpectrumParamsSection key="spectrum-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumParams: params })} />,
  ].filter(Boolean) as React.ReactNode[];

  return (
    <>
      <LayerEditorFrame
        specific={<SpectrumLayerEditor activeLayer={activeLayer} spectrumStylePreviewData={spectrumStylePreviewData} onOpenSpectrumPicker={() => setOpen(true)} />}
        sections={sections}
        commonProps={commonProps}
      />
      {open && (
        <SpectrumPickerModal
          current={activeLayer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          spectrumStyles={spectrumStylesForPicker()}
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
