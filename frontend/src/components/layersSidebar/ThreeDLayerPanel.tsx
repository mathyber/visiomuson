import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import SchemaParamsPanel from '../SchemaParamsPanel.js';
import AddVisualLayerModal, { threeDVisualKey } from '../AddVisualLayerModal.js';
import type { ThreeDEffectPreviewData } from '../threeDPreviewData.js';
import {
  DEFAULT_THREE_D_EFFECT,
  getThreeDEffectDefaults,
  getThreeDEffectSchema,
  type ThreeDEffectName,
} from '../../visualizer/threeDEffects/registry.js';
import { effectUsesSpectrum, getEffectDefaults, getEffectSpectrumCommonDefaults, isOnDefaultPalette, type EffectName } from '@shared/effects/registry.js';
import { getSpectrumDefaults, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { globalAiEffectLayerPatch, savedAiEffectLayerPatch } from '../../layers/layerFactories.js';

interface Props {
  activeLayer: Layer;
  userRole: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  commonProps: LayerCommonProps;
  threeDEffectPreviewData: ThreeDEffectPreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function ThreeDLayerPanel({ activeLayer, userRole, aiEffectsEnabled, commonProps, threeDEffectPreviewData, onLayerChange }: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const effectName = (activeLayer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName;
  const current = { ...getThreeDEffectDefaults(effectName), ...activeLayer.threeDParams };
  // 3D effects have no per-effect palette default (Case A scope is effects only — see CLAUDE.md),
  // so "still on default" here just means "never touched the palette picker at all".
  const stillOnDefaultPalette = isOnDefaultPalette(undefined, activeLayer.palette, activeLayer.customPalette);

  return (
    <>
      <LayerEditorFrame
        sections={[
          <SchemaParamsPanel
            key="3d-params"
            title={t('threeDParameters')}
            schema={getThreeDEffectSchema(effectName)}
            current={current}
            onChange={(params) => onLayerChange(activeLayer.id, { threeDParams: params })}
            resetTitle={t('resetTransform')}
          />,
        ]}
        commonProps={commonProps}
        onHeaderClick={() => setOpen(true)}
      />
      {open && (
        <AddVisualLayerModal
          userRole={userRole}
          aiEffectsEnabled={aiEffectsEnabled}
          current={threeDVisualKey(effectName)}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          layerPaletteIsDefault={stillOnDefaultPalette}
          effectLayerPreviewData={commonProps.effectLayerPreviewData}
          spectrumStylePreviewData={commonProps.spectrumStylePreviewData}
          threeDEffectPreviewData={threeDEffectPreviewData}
          onSelectEffect={(name: EffectName) => onLayerChange(activeLayer.id, {
            modules: [makeGeneratorModule('effect')],
            effect: name,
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
