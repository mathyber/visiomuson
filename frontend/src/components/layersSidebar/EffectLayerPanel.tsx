import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import EffectLayerEditor from './EffectLayerEditor.js';
import EffectPickerModal from '../EffectPickerModal.js';
import { EffectParamsSection, EffectSpectrumCommonSection } from './LayerDynamicSections.js';
import { effectUsesSpectrum, getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';

interface Props {
  activeLayer: Layer;
  lang: 'ru' | 'en';
  t: (key: any) => string;
  commonProps: LayerCommonProps;
  effectLayerPreviewData: EffectLayerPreviewData;
  visibleEffectNames: EffectName[];
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function EffectLayerPanel({
  activeLayer, lang, t, commonProps, effectLayerPreviewData, visibleEffectNames, onLayerChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const sections: React.ReactNode[] = [
    effectUsesSpectrum((activeLayer.effect ?? 'waveform') as EffectName) ? (
      <EffectSpectrumCommonSection key="effect-spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectSpectrumCommon: params })} />
    ) : null,
    <EffectParamsSection key="effect-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })} />,
  ].filter(Boolean) as React.ReactNode[];

  return (
    <>
      <LayerEditorFrame
        specific={<EffectLayerEditor activeLayer={activeLayer} lang={lang} t={t} effectLayerPreviewData={effectLayerPreviewData} onOpenEffectPicker={() => setOpen(true)} />}
        sections={sections}
        commonProps={commonProps}
      />
      {open && (
        <EffectPickerModal
          current={activeLayer.effect ?? 'waveform'}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          effectNames={visibleEffectNames}
          onSelect={name => onLayerChange(activeLayer.id, {
            effect: name,
            effectSpectrumCommon: effectUsesSpectrum(name) ? getEffectSpectrumCommonDefaults(name) : undefined,
            effectParams: getEffectDefaults(name),
          })}
          onClose={() => setOpen(false)}
          effectLayerPreviewData={effectLayerPreviewData}
        />
      )}
    </>
  );
}
