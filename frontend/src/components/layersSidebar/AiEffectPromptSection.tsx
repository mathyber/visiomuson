import { useState } from 'react';
import SidebarSection from '../SidebarSection.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { Layer } from '../../api/client.js';

interface Props {
  layer: Layer;
  onChange: (params: Record<string, unknown>) => void;
}

/** Prompt + Generate/Regenerate UI for the 'aicustom' effect — doubles as the first-generation
 * flow (no effectParams.aiSource yet) and the regenerate flow (source already present). */
export default function AiEffectPromptSection({ layer, onChange }: Props) {
  const { t } = useT();
  const currentPrompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt : '';
  const hasSource = typeof layer.effectParams?.aiSource === 'string' && (layer.effectParams.aiSource as string).length > 0;
  const [draft, setDraft] = useState(currentPrompt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    const prompt = draft.trim();
    if (!prompt) return;
    setLoading(true);
    setError('');
    try {
      const { code } = await api.aiEffects.generate(prompt);
      onChange({ ...layer.effectParams, aiSource: code, aiPrompt: prompt });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiEffectGenerateFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SidebarSection title={t('aiEffectSectionTitle')}>
      <textarea
        rows={3}
        placeholder={t('aiEffectPromptPlaceholder')}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="sb-textarea"
        disabled={loading}
      />
      <button className="btn" disabled={loading || !draft.trim()} onClick={() => void handleGenerate()}>
        {loading ? t('aiEffectGenerating') : hasSource ? t('aiEffectRegenerate') : t('aiEffectGenerate')}
      </button>
      {error && <div className="auth-error">{error}</div>}
    </SidebarSection>
  );
}
