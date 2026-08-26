import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n/index.js';
import type { Layer } from '../api/client.js';
import AiEffectPromptSection from '../components/layersSidebar/AiEffectPromptSection.js';
import { EffectFontSection, EffectParamsSection, EffectSpectrumCommonSection } from '../components/layersSidebar/LayerDynamicSections.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { aiSourceUsesFont } from '@shared/effects/aiSandbox/hostCtxBridge.js';
import type { RuntimeIssue } from '@shared/effects/aiSandbox/AiCustomEffect.js';

interface Props {
  layer: Layer | undefined;
  /** For the "open full editor" escape hatch — undefined only in the split-second before a fresh
   * project has finished loading. */
  projectId: string | undefined;
  userRole?: 'user' | 'admin';
  getAiEffectRuntimeIssue?: (layerId: string, effectName: string) => RuntimeIssue | null;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
  onUploadAiEffectImage: (file: File) => Promise<string>;
}

function isQuickAiEffectLayer(layer: Layer | undefined): layer is Layer {
  return Boolean(layer) && layer!.effect === 'aicustom' && layer!.effectParams?.aiQuickCreate === true;
}

/**
 * Quick Create's project page (App.tsx's quickMode): the single layer's own AI prompt/spectrum/
 * param controls, injected into the ordinary left `Sidebar` (via its `extraSections` prop) right
 * after "Source" — merges what would normally be a separate right-hand layer panel
 * (AiEffectLayerPanel.tsx, minus its header/blend-mode/processor-chain chrome) into that one
 * column, matching the mockup's single-sidebar layout.
 */
export default function QuickEffectSections({
  layer, projectId, userRole, getAiEffectRuntimeIssue, onLayerChange, onUploadAiEffectImage,
}: Props) {
  const { t } = useT();
  const navigate = useNavigate();
  const openFullEditorButton = projectId && (
    <button type="button" className="btn-full" onClick={() => navigate(`/projects/${projectId}`)}>
      {t('quickCreateOpenFullEditor')}
    </button>
  );

  if (!isQuickAiEffectLayer(layer)) {
    return (
      <div className='quick-open-full'>
        <p className="auth-notice">{t('quickCreateNotQuickProject')}</p>
        {openFullEditorButton}
      </div>
    );
  }

  const aiSource = typeof layer.effectParams?.aiSource === 'string' ? layer.effectParams.aiSource : '';
  const showSpectrumSection = aiSourceUsesSpectrum(aiSource);
  const showFontSection = aiSourceUsesFont(aiSource);

  return (
    <>
      <div className='quick-open-full'>
        {openFullEditorButton}
      </div>

      <AiEffectPromptSection
        layer={layer}
        userRole={userRole}
        getRuntimeIssue={getAiEffectRuntimeIssue ? () => getAiEffectRuntimeIssue(layer.id, 'aicustom') : undefined}
        onChange={(params) => onLayerChange(layer.id, { effectParams: params })}
      />
      {showSpectrumSection && (
        <EffectSpectrumCommonSection
          layer={layer}
          onChange={(params) => onLayerChange(layer.id, { effectSpectrumCommon: params })}
          defaultOpen={false}
        />
      )}
      {showFontSection && (
        <EffectFontSection
          layer={layer}
          onChange={(font) => onLayerChange(layer.id, { effectParams: { ...layer.effectParams, aiFont: font } })}
        />
      )}
      <EffectParamsSection
        layer={layer}
        onChange={(params) => onLayerChange(layer.id, { effectParams: params })}
        onUploadImage={onUploadAiEffectImage}
      />
    </>
  );
}
