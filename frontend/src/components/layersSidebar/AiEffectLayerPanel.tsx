import type { Layer } from '../../api/client.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import { EffectFontSection, EffectParamsSection, EffectSpectrumCommonSection } from './LayerDynamicSections.js';
import AiEffectPromptSection from './AiEffectPromptSection.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';

interface Props {
  activeLayer: Layer;
  getAiEffectRuntimeIssue?: (layerId: string, effectName: string) => RuntimeIssue | null;
  commonProps: LayerCommonProps;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  /** For `type: "image"` params — see SchemaParamsPanel.tsx/LayerDynamicSections.tsx. */
  onUploadImage?: (file: File) => Promise<string>;
}

/**
 * Dedicated panel for the 'aicustom' effect — split out of EffectLayerPanel (which handles the
 * other ~40 hand-written effects) once the aicustom-specific branching there (spectrum/font
 * section gating, the prompt UI's placement) grew large enough to be its own concern. Still a
 * generator-type 'effect' layer under the hood (same registry entry, same render dispatch as
 * every other effect) — this split is UI-organization only, not an architecture change; see the
 * "AI-effect as its own generator type?" discussion this was weighed against.
 *
 * Unlike EffectLayerPanel/SpectrumLayerPanel/ThreeDLayerPanel, the header does NOT open
 * AddVisualLayerModal to switch generator type — an AI-effect layer's "content" is the prompt,
 * not a picker selection, so that entry point was removed here specifically (regenerate via the
 * prompt section instead; delete+recreate to switch away from an AI effect entirely).
 */
export default function AiEffectLayerPanel({
  activeLayer, getAiEffectRuntimeIssue, commonProps, onLayerChange, onUploadImage,
}: Props) {
  const aiSource = typeof activeLayer.effectParams?.aiSource === 'string' ? activeLayer.effectParams.aiSource : '';
  const showSpectrumSection = aiSourceUsesSpectrum(aiSource);
  const showFontSection = aiSourceUsesFont(aiSource);
  const sections: React.ReactNode[] = [
    showSpectrumSection ? (
      <EffectSpectrumCommonSection key="effect-spectrum-common" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectSpectrumCommon: params })} />
    ) : null,
    showFontSection ? (
      <EffectFontSection key="effect-font" layer={activeLayer} onChange={(font) => onLayerChange(activeLayer.id, { effectParams: { ...activeLayer.effectParams, aiFont: font } })} />
    ) : null,
    <EffectParamsSection key="effect-params" layer={activeLayer} onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })} onUploadImage={onUploadImage} />,
  ].filter(Boolean) as React.ReactNode[];

  // Same placement as TextLayerPanel/ImageLayerPanel's `specific`: what the layer's own content
  // actually IS (here: the prompt/generated effect) sits right under the header, not folded into
  // the generic collapsible sections below.
  const specific = (
    <AiEffectPromptSection
      key={`ai-effect-prompt-${activeLayer.id}`}
      layer={activeLayer}
      getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(activeLayer.id, 'aicustom') : undefined}
      onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
    />
  );

  return (
    <LayerEditorFrame
      specific={specific}
      sections={sections}
      commonProps={commonProps}
    />
  );
}
