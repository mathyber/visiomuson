import { useState } from 'react';
import type { Layer } from '../../api/client.js';
import type { EffectLayerPreviewData } from '../Sidebar.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import AddVisualLayerModal, { effectVisualKey } from '../AddVisualLayerModal.js';
import { EffectFontSection, EffectParamsSection, EffectSpectrumCommonSection } from './LayerDynamicSections.js';
import AiEffectPromptSection from './AiEffectPromptSection.js';
import { effectUsesSpectrum, getEffectDefaults, getEffectSpectrumCommonDefaults, type EffectName } from '@shared/effects/registry.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import { getSpectrumDefaults, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { getThreeDEffectDefaults } from '../../visualizer/threeDEffects/registry.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';

interface Props {
  activeLayer: Layer;
  userRole: 'user' | 'admin';
  aiEffectsEnabled?: boolean;
  getAiEffectRuntimeIssue?: (layerId: string, effectName: string) => RuntimeIssue | null;
  commonProps: LayerCommonProps;
  effectLayerPreviewData: EffectLayerPreviewData;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

export default function EffectLayerPanel({
  activeLayer, userRole, aiEffectsEnabled = false, getAiEffectRuntimeIssue, commonProps, effectLayerPreviewData, onLayerChange,
}: Props) {
  const [open, setOpen] = useState(false);
  // AI effects don't have a fixed answer — unlike hand-written effects (always or never spectrum-
  // reactive), each one's own generated source decides, so it's checked directly instead of going
  // through the static per-effect-type registry flag.
  const aiSource = activeLayer.effect === 'aicustom' && typeof activeLayer.effectParams?.aiSource === 'string'
    ? activeLayer.effectParams.aiSource
    : '';
  const showSpectrumSection = activeLayer.effect === 'aicustom'
    ? aiSourceUsesSpectrum(aiSource)
    : effectUsesSpectrum((activeLayer.effect ?? 'waveform') as EffectName);
  const showFontSection = activeLayer.effect === 'aicustom' && aiSourceUsesFont(aiSource);
  const sections: React.ReactNode[] = [
    showSpectrumSection ? (
      <EffectSpectrumCommonSection key="effect-spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectSpectrumCommon: params })} />
    ) : null,
    showFontSection ? (
      <EffectFontSection key="effect-font" layer={activeLayer} onChange={(font) => onLayerChange(activeLayer.id, { effectParams: { ...activeLayer.effectParams, aiFont: font } })} />
    ) : null,
    <EffectParamsSection key="effect-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })} />,
  ].filter(Boolean) as React.ReactNode[];

  // Same placement as TextLayerPanel/ImageLayerPanel's `specific`: what the layer's own content
  // actually IS (text, an uploaded image, here the prompt/generated effect) sits right under the
  // header, not folded into the generic collapsible sections below.
  const specific = activeLayer.effect === 'aicustom' ? (
    <AiEffectPromptSection
      key={`ai-effect-prompt-${activeLayer.id}`}
      layer={activeLayer}
      getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(activeLayer.id, 'aicustom') : undefined}
      onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
    />
  ) : undefined;

  return (
    <>
      <LayerEditorFrame
        specific={specific}
        sections={sections}
        commonProps={commonProps}
        onHeaderClick={() => setOpen(true)}
      />
      {open && (
        <AddVisualLayerModal
          userRole={userRole}
          aiEffectsEnabled={aiEffectsEnabled}
          current={effectVisualKey((activeLayer.effect ?? 'waveform') as EffectName)}
          paletteName={activeLayer.palette ?? 'neon'}
          customPalette={activeLayer.customPalette}
          effectLayerPreviewData={effectLayerPreviewData}
          spectrumStylePreviewData={commonProps.spectrumStylePreviewData}
          threeDEffectPreviewData={commonProps.threeDEffectPreviewData}
          onSelectEffect={name => onLayerChange(activeLayer.id, {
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
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
