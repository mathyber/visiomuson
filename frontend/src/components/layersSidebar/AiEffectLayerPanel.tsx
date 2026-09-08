import { useEffect, useState } from 'react';
import type { Layer } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import LayerEditorFrame, { type LayerCommonProps } from './LayerEditorFrame.js';
import { EffectFontSection, EffectParamsSection, EffectSpectrumCommonSection } from './LayerDynamicSections.js';
import AiEffectPromptSection from './AiEffectPromptSection.js';
import CustomCodeSection from './CustomCodeSection.js';
import { isCustomCodeLayer } from './customCode.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import { isOnEffectDefaultPalette, resolvePaletteSpec } from '@shared/effects/registry.js';

const RUNTIME_ISSUE_POLL_MS = 700;

interface Props {
  activeLayer: Layer;
  /** Gates the "save as a global effect" option in AiEffectPromptSection.tsx (CLAUDE.md). */
  userRole?: 'user' | 'admin';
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
 * Also serves the admin-only "own code" layer (customCode.ts) — the very same 'aicustom' effect
 * with hand-written rather than generated source. It swaps AiEffectPromptSection for
 * CustomCodeSection and otherwise reuses this panel unchanged, since everything else about such a
 * layer (params, spectrum/font gating, runtime-issue reporting) is already identical.
 *
 * Unlike EffectLayerPanel/SpectrumLayerPanel/ThreeDLayerPanel, the header does NOT open
 * AddVisualLayerModal to switch generator type — an AI-effect layer's "content" is the prompt,
 * not a picker selection, so that entry point was removed here specifically (regenerate via the
 * prompt section instead; delete+recreate to switch away from an AI effect entirely).
 *
 * A layer instantiated from the saved-effects library (`effectParams.aiSavedEffectId`) or from an
 * admin-curated global effect (`effectParams.aiGlobalEffectId` — see AddVisualLayerModal.tsx)
 * skips AiEffectPromptSection entirely: it was saved because it already worked the way its author
 * wanted, so there's no prompt/chat "fix" flow to show — a global effect's end user shouldn't even
 * be able to tell it was AI-generated — only the same tunable-params sections any other effect
 * gets. Re-authoring it via chat would need a fresh generation anyway (this class has no
 * getState/setState continuity — see CLAUDE.md), so treating it as "done" here rather than
 * half-editable avoids a confusing in-between state.
 */
export default function AiEffectLayerPanel({
  activeLayer, userRole, getAiEffectRuntimeIssue, commonProps, onLayerChange, onUploadImage,
}: Props) {
  const { t } = useT();
  const aiSource = typeof activeLayer.effectParams?.aiSource === 'string' ? activeLayer.effectParams.aiSource : '';
  // A non-admin who ends up with one of these (a shared/copied project) gets the same read-only
  // treatment a library effect gets — params only, no editor — rather than a code box they aren't
  // meant to have.
  const isCustomCode = isCustomCodeLayer(activeLayer);
  const showCodeEditor = isCustomCode && userRole === 'admin';
  const isFinishedAiEffect = typeof activeLayer.effectParams?.aiSavedEffectId === 'string'
    || typeof activeLayer.effectParams?.aiGlobalEffectId === 'string'
    || (isCustomCode && !showCodeEditor);

  // A saved-library/global layer skips AiEffectPromptSection (see doc comment below), which is
  // otherwise what surfaces this — poll it here too so a "finished" effect that starts faulting at
  // runtime (e.g. an extreme parameter drag) still gets an honest on-screen warning instead of
  // silently going wrong with no indication anywhere in the editor.
  const [finishedRuntimeIssue, setFinishedRuntimeIssue] = useState<RuntimeIssue | null>(null);
  useEffect(() => {
    if (!isFinishedAiEffect || !getAiEffectRuntimeIssue) {
      setFinishedRuntimeIssue(null);
      return;
    }
    const poll = () => setFinishedRuntimeIssue(getAiEffectRuntimeIssue(activeLayer.id, 'aicustom'));
    poll();
    const id = window.setInterval(poll, RUNTIME_ISSUE_POLL_MS);
    return () => window.clearInterval(id);
  }, [isFinishedAiEffect, getAiEffectRuntimeIssue, activeLayer.id]);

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
  const specific = showCodeEditor ? (
    <CustomCodeSection
      key={`custom-code-${activeLayer.id}`}
      layer={activeLayer}
      userRole={userRole}
      getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(activeLayer.id, 'aicustom') : undefined}
      onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
    />
  ) : isFinishedAiEffect ? (
    finishedRuntimeIssue ? (
      <div className="auth-error">{t('aiEffectRuntimeIssuePrefix')}: {finishedRuntimeIssue.message}</div>
    ) : null
  ) : (
    <AiEffectPromptSection
      key={`ai-effect-prompt-${activeLayer.id}`}
      layer={activeLayer}
      userRole={userRole}
      getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(activeLayer.id, 'aicustom') : undefined}
      onChange={(params) => onLayerChange(activeLayer.id, { effectParams: params })}
      onApplyDefaultPalette={(spec) => {
        if (!isOnEffectDefaultPalette('aicustom', activeLayer.palette, activeLayer.customPalette)) return;
        onLayerChange(activeLayer.id, resolvePaletteSpec(spec));
      }}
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
