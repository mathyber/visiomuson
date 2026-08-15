import { useEffect, useState } from 'react';
import SidebarSection from '../SidebarSection.js';
import { useT } from '../../i18n/index.js';
import { api } from '../../api/client.js';
import type { Layer } from '../../api/client.js';

const RUNTIME_ISSUE_POLL_MS = 700;

interface Props {
  layer: Layer;
  /** Polls the live preview engine for a reason this layer's compiled effect isn't drawing
   * correctly right now. Absent = no engine to ask (e.g. this panel rendered somewhere without
   * one) — the warning just never shows rather than erroring. */
  getRuntimeIssue?: () => string | null;
  onChange: (params: Record<string, unknown>) => void;
}

/** Prompt + Generate/Regenerate/Fix UI for the 'aicustom' effect — doubles as the first-generation
 * flow (no effectParams.aiSource yet) and the regenerate/fix flow (source already present). */
export default function AiEffectPromptSection({ layer, getRuntimeIssue, onChange }: Props) {
  const { t } = useT();
  const currentPrompt = typeof layer.effectParams?.aiPrompt === 'string' ? layer.effectParams.aiPrompt : '';
  const currentSource = typeof layer.effectParams?.aiSource === 'string' ? layer.effectParams.aiSource : '';
  const hasSource = currentSource.length > 0;
  const [draft, setDraft] = useState(currentPrompt);
  const [fixInstruction, setFixInstruction] = useState('');
  const [busy, setBusy] = useState<'generate' | 'fix' | null>(null);
  const [error, setError] = useState('');
  const [runtimeIssue, setRuntimeIssue] = useState<string | null>(null);

  // Runtime state (compiled/faulted) lives inside the live preview engine, not in React state —
  // see VisualizerEngine.getEffectRuntimeIssue's doc comment for why this has to be polled rather
  // than pushed. Only worth polling once there's something compiled to report on.
  useEffect(() => {
    if (!hasSource || !getRuntimeIssue) {
      setRuntimeIssue(null);
      return;
    }
    setRuntimeIssue(getRuntimeIssue());
    const id = window.setInterval(() => setRuntimeIssue(getRuntimeIssue()), RUNTIME_ISSUE_POLL_MS);
    return () => window.clearInterval(id);
  }, [hasSource, getRuntimeIssue]);

  const handleGenerate = async () => {
    const prompt = draft.trim();
    if (!prompt) return;
    setBusy('generate');
    setError('');
    try {
      const { code } = await api.aiEffects.generate(prompt);
      onChange({ ...layer.effectParams, aiSource: code, aiPrompt: prompt });
      setFixInstruction('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiEffectGenerateFailed'));
    } finally {
      setBusy(null);
    }
  };

  const handleFix = async () => {
    const instruction = fixInstruction.trim();
    if (!instruction || !hasSource) return;
    setBusy('fix');
    setError('');
    try {
      const { code } = await api.aiEffects.refine({
        originalPrompt: currentPrompt || draft.trim(),
        previousCode: currentSource,
        instruction,
      });
      onChange({ ...layer.effectParams, aiSource: code });
      setFixInstruction('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiEffectFixFailed'));
    } finally {
      setBusy(null);
    }
  };

  const busyGenerate = busy === 'generate';
  const busyFix = busy === 'fix';
  const anyBusy = busy !== null;

  return (
    <SidebarSection title={t('aiEffectSectionTitle')}>
      <textarea
        rows={3}
        placeholder={t('aiEffectPromptPlaceholder')}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="sb-textarea"
        disabled={anyBusy}
      />
      <button className="btn" disabled={anyBusy || !draft.trim()} onClick={() => void handleGenerate()}>
        {busyGenerate ? t('aiEffectGenerating') : hasSource ? t('aiEffectRegenerate') : t('aiEffectGenerate')}
      </button>

      {hasSource && (
        <>
          <textarea
            rows={2}
            placeholder={t('aiEffectFixPlaceholder')}
            value={fixInstruction}
            onChange={(e) => setFixInstruction(e.target.value)}
            className="sb-textarea"
            disabled={anyBusy}
          />
          <button className="btn" disabled={anyBusy || !fixInstruction.trim()} onClick={() => void handleFix()}>
            {busyFix ? t('aiEffectFixing') : t('aiEffectFix')}
          </button>
        </>
      )}

      {error && <div className="auth-error">{error}</div>}
      {!error && runtimeIssue && (
        <div className="auth-error">{t('aiEffectRuntimeIssuePrefix')}: {runtimeIssue}</div>
      )}
    </SidebarSection>
  );
}
