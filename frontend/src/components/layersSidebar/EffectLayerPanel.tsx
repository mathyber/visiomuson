import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import AddVisualLayerModal, { effectVisualKey } from '../AddVisualLayerModal.js';
import { EffectFontSection, EffectParamsSection, EffectSpectrumCommonSection } from './LayerDynamicSections.js';
import { effectUsesFont, effectUsesSpectrum, getEffectDefaultPalettePatch, getEffectDefaults, getEffectSpectrumCommonDefaults, isOnEffectDefaultPalette, type EffectName } from '@shared/effects/registry.js';
import { getSpectrumDefaults, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { getThreeDEffectDefaults } from '../../visualizer/threeDEffects/registry.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { globalAiEffectLayerPatch, savedAiEffectLayerPatch } from '../../layers/layerFactories.js';

interface Props {
  activeLayer: Layer;
  userRole: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  commonProps: LayerCommonProps;
  effectLayerPreviewData: EffectLayerPreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function EffectLayerPanel({
  activeLayer, userRole, aiEffectsEnabled, commonProps, effectLayerPreviewData, onLayerChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const effectName = (activeLayer.effect ?? 'waveform') as EffectName;
  // Only follow a newly-picked effect's own palette if the layer was still sitting on the
  // *previous* effect's default (i.e. the user never touched the palette picker) — an explicit
  // choice (or a custom palette) is left alone. See CLAUDE.md Case A / EffectDefinition.defaultPalette.
  const stillOnDefaultPalette = isOnEffectDefaultPalette(effectName, activeLayer.palette, activeLayer.customPalette);
  const sections: React.ReactNode[] = [
    effectUsesSpectrum(effectName) ? (
      <EffectSpectrumCommonSection key="effect-spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectSpectrumCommon: params })} />
    ) : null,
    effectUsesFont(effectName) ? (
      <EffectFontSection key="effect-font" layer={activeLayer} onChange={(font) => onLayerChange(activeLayer.id, { effectParams: { ...activeLayer.effectParams, aiFont: font } })} />
    ) : null,
    <EffectParamsSection key="effect-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })} onUploadImage={commonProps.onUploadImage} />,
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
          current={effectVisualKey(effectName)}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          layerPaletteIsDefault={stillOnDefaultPalette}
          effectLayerPreviewData={effectLayerPreviewData}
          spectrumStylePreviewData={commonProps.spectrumStylePreviewData}
          threeDEffectPreviewData={commonProps.threeDEffectPreviewData}
          onSelectEffect={name => onLayerChange(activeLayer.id, {
            modules: [makeGeneratorModule('effect')],
            effect: name,
            ...(stillOnDefaultPalette ? getEffectDefaultPalettePatch(name) : {}),
            effectSpectrumCommon: effectUsesSpectrum(name) ? getEffectSpectrumCommonDefaults(name) : undefined,
            effectParams: getEffectDefaults(name),
          })}
          onSelectSpectrum={(style: SpectrumStyle) => onLayerChange(activeLayer.id, {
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
