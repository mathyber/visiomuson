import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { SpectrumStylePreviewData } from '../SpectrumPickerModal.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import AddVisualLayerModal, { spectrumVisualKey } from '../AddVisualLayerModal.js';
import { SpectrumCommonSection, SpectrumParamsSection } from './LayerDynamicSections.js';
import SpectrumPresetExportSection from './SpectrumPresetExportSection.js';
import { DEFAULT_SPECTRUM_STYLE, getSpectrumDefaults, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { effectUsesSpectrum, getEffectDefaults, getEffectSpectrumCommonDefaults, isOnDefaultPalette, type EffectName } from '@shared/effects/registry.js';
import { getThreeDEffectDefaults } from '../../visualizer/threeDEffects/registry.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { globalAiEffectLayerPatch, savedAiEffectLayerPatch } from '../../layers/layerFactories.js';

interface Props {
  activeLayer: Layer;
  userRole: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  commonProps: LayerCommonProps;
  spectrumStylePreviewData: SpectrumStylePreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function SpectrumLayerPanel({ activeLayer, userRole, aiEffectsEnabled, commonProps, spectrumStylePreviewData, onLayerChange }: Props) {
  const [open, setOpen] = useState(false);
  // Spectrum layers have no per-style palette default (Case A scope is effects only — see
  // CLAUDE.md), so "still on default" here just means "never touched the palette picker at all".
  const stillOnDefaultPalette = isOnDefaultPalette(undefined, activeLayer.palette, activeLayer.customPalette);
  const sections: React.ReactNode[] = [
    userRole === 'admin' ? <SpectrumPresetExportSection key="spectrum-preset-export" activeLayer={activeLayer} /> : null,
    <SpectrumCommonSection key="spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumCommon: params })} />,
    <SpectrumParamsSection key="spectrum-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { spectrumParams: params })} />,
  ].filter(Boolean) as React.ReactNode[];

  return (
    <>
      <LayerEditorFrame
        sections={sections}
        commonProps={commonProps}
        onHeaderClick={() => setOpen(true)}
      />
      {open && (
        <AddVisualLayerModal
          userRole={userRole}
          aiEffectsEnabled={aiEffectsEnabled}
          current={spectrumVisualKey((activeLayer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle)}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          layerPaletteIsDefault={stillOnDefaultPalette}
          effectLayerPreviewData={commonProps.effectLayerPreviewData}
          spectrumStylePreviewData={spectrumStylePreviewData}
          threeDEffectPreviewData={commonProps.threeDEffectPreviewData}
          onSelectEffect={(name: EffectName) => onLayerChange(activeLayer.id, {
            modules: [makeGeneratorModule('effect')],
            effect: name,
            effectSpectrumCommon: effectUsesSpectrum(name) ? getEffectSpectrumCommonDefaults(name) : undefined,
            effectParams: getEffectDefaults(name),
          })}
          onSelectSpectrum={style => onLayerChange(activeLayer.id, {
            modules: [makeGeneratorModule('spectrum')],
            spectrumStyle: style,
            spectrumCommon: getSpectrumStyleCommonDefaults(style),
            spectrumParams: getSpectrumDefaults(style),
          })}
          onSelect3d={(name) => onLayerChange(activeLayer.id, {
            modules: [makeGeneratorModule('3d')],
            threeDEffect: name,
            threeDParams: getThreeDEffectDefaults(name),
          })}
          onSelectSavedEffect={(effect) => {
            const { palette, customPalette, ...patch } = savedAiEffectLayerPatch(effect);
            onLayerChange(activeLayer.id, { ...patch, ...(stillOnDefaultPalette ? { palette, customPalette } : {}) });
          }}
          onSelectGlobalEffect={(effect) => {
            const { palette, customPalette, ...patch } = globalAiEffectLayerPatch(effect);
            onLayerChange(activeLayer.id, { ...patch, ...(stillOnDefaultPalette ? { palette, customPalette } : {}) });
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
