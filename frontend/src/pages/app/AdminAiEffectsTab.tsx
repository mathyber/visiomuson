import { useEffect, useState } from 'react';
import { api, type AiEffectsSettingsSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import AiModelCatalogSection from './AiModelCatalogSection.js';

export default function AdminAiEffectsTab() {
  const { t } = useT();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<AiEffectsSettingsSummary | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [reasoningEffortDraft, setReasoningEffortDraft] = useState('');
  const [dailyCreditGrantDraft, setDailyCreditGrantDraft] = useState('');
  const [creditValueUsdDraft, setCreditValueUsdDraft] = useState('');
  const [anthropicApiKeyDraft, setAnthropicApiKeyDraft] = useState('');
  const [deepseekApiKeyDraft, setDeepseekApiKeyDraft] = useState('');
  const [grokApiKeyDraft, setGrokApiKeyDraft] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await api.admin.getAiEffectsSettings();
      setSummary(next);
      setReasoningEffortDraft(next.reasoningEffort ?? '');
      setDailyCreditGrantDraft(String(next.dailyCreditGrant));
      setCreditValueUsdDraft(String(next.creditValueUsd));
      setApiKeyDraft('');
      setAnthropicApiKeyDraft('');
      setDeepseekApiKeyDraft('');
      setGrokApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const patch: {
        apiKey?: string;
        reasoningEffort?: string | null;
        dailyCreditGrant?: number;
        creditValueUsd?: number;
        anthropicApiKey?: string;
        deepseekApiKey?: string;
        grokApiKey?: string;
      } = {};
      if (apiKeyDraft.trim()) patch.apiKey = apiKeyDraft.trim();
      if (summary && reasoningEffortDraft.trim() !== (summary.reasoningEffort ?? '')) {
        patch.reasoningEffort = reasoningEffortDraft.trim() || null;
      }
      const dailyCreditGrantNum = Number(dailyCreditGrantDraft);
      if (summary && Number.isInteger(dailyCreditGrantNum) && dailyCreditGrantNum >= 0 && dailyCreditGrantNum !== summary.dailyCreditGrant) {
        patch.dailyCreditGrant = dailyCreditGrantNum;
      }
      const creditValueUsdNum = Number(creditValueUsdDraft);
      if (summary && Number.isFinite(creditValueUsdNum) && creditValueUsdNum >= 0 && creditValueUsdNum !== summary.creditValueUsd) {
        patch.creditValueUsd = creditValueUsdNum;
      }
      if (anthropicApiKeyDraft.trim()) patch.anthropicApiKey = anthropicApiKeyDraft.trim();
      if (deepseekApiKeyDraft.trim()) patch.deepseekApiKey = deepseekApiKeyDraft.trim();
      if (grokApiKeyDraft.trim()) patch.grokApiKey = grokApiKeyDraft.trim();
      const next = await api.admin.updateAiEffectsSettings(patch);
      setSummary(next);
      setReasoningEffortDraft(next.reasoningEffort ?? '');
      setDailyCreditGrantDraft(String(next.dailyCreditGrant));
      setCreditValueUsdDraft(String(next.creditValueUsd));
      setApiKeyDraft('');
      setAnthropicApiKeyDraft('');
      setDeepseekApiKeyDraft('');
      setGrokApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.updateAiEffectsSettings({ apiKey: null });
      setSummary(next);
      setApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearAnthropicKey = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.updateAiEffectsSettings({ anthropicApiKey: null });
      setSummary(next);
      setAnthropicApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearDeepseekKey = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.updateAiEffectsSettings({ deepseekApiKey: null });
      setSummary(next);
      setDeepseekApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleClearGrokKey = async () => {
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.updateAiEffectsSettings({ grokApiKey: null });
      setSummary(next);
      setGrokApiKeyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiEffectsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const dirty = Boolean(apiKeyDraft.trim())
    || (summary !== null && reasoningEffortDraft.trim() !== (summary.reasoningEffort ?? ''))
    || (summary !== null && dailyCreditGrantDraft !== String(summary.dailyCreditGrant))
    || (summary !== null && creditValueUsdDraft !== String(summary.creditValueUsd))
    || Boolean(anthropicApiKeyDraft.trim())
    || Boolean(deepseekApiKeyDraft.trim())
    || Boolean(grokApiKeyDraft.trim());

  return (
    <TabContentBlock
      label="adminAiEffectsTitle"
      loading={loading}
      error={error}
      description={t('adminAiEffectsSubtitle')}
      onClickButton={() => void load()}
      buttonLabel="adminAiEffectsRefresh"
    >
      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminAiEffectsHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {error && <div className="auth-error">{error}</div>}

          {summary && (
            <>
              <label className="admin-policy-row">
                <span>{t('adminAiEffectsApiKey')}</span>
                <input
                  type="password"
                  className="auth-input"
                  placeholder={summary.configured ? summary.keyPreview ?? '' : t('adminAiEffectsApiKeyPlaceholder')}
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  autoComplete="off"
                />
                <small className="admin-policy-hint">
                  {summary.configured
                    ? `${t('adminAiEffectsCurrentKey')}: ${summary.keyPreview}`
                    : t('adminAiEffectsNoKey')}
                </small>
              </label>

              <label className="admin-policy-row">
                <span>{t('adminAiEffectsReasoningEffort')}</span>
                <input
                  type="text"
                  className="auth-input"
                  placeholder={t('adminAiEffectsReasoningEffortPlaceholder')}
                  value={reasoningEffortDraft}
                  onChange={(e) => setReasoningEffortDraft(e.target.value)}
                />
                <small className="admin-policy-hint">{t('adminAiEffectsReasoningEffortHint')}</small>
              </label>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminAiEffectsSave')}
                </button>
                <button className="btn" disabled={saving || !summary.configured} onClick={() => void handleClearKey()}>
                  {t('adminAiEffectsClearKey')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminAiEffectsAnthropicHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {summary && (
            <>
              <label className="admin-policy-row">
                <span>{t('adminAiEffectsAnthropicApiKey')}</span>
                <input
                  type="password"
                  className="auth-input"
                  placeholder={summary.anthropicConfigured ? summary.anthropicKeyPreview ?? '' : t('adminAiEffectsApiKeyPlaceholder')}
                  value={anthropicApiKeyDraft}
                  onChange={(e) => setAnthropicApiKeyDraft(e.target.value)}
                  autoComplete="off"
                />
                <small className="admin-policy-hint">
                  {summary.anthropicConfigured
                    ? `${t('adminAiEffectsCurrentKey')}: ${summary.anthropicKeyPreview}`
                    : t('adminAiEffectsNoKey')}
                </small>
              </label>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminAiEffectsSave')}
                </button>
                <button className="btn" disabled={saving || !summary.anthropicConfigured} onClick={() => void handleClearAnthropicKey()}>
                  {t('adminAiEffectsClearKey')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminAiEffectsDeepseekHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {summary && (
            <>
              <label className="admin-policy-row">
                <span>{t('adminAiEffectsDeepseekApiKey')}</span>
                <input
                  type="password"
                  className="auth-input"
                  placeholder={summary.deepseekConfigured ? summary.deepseekKeyPreview ?? '' : t('adminAiEffectsApiKeyPlaceholder')}
                  value={deepseekApiKeyDraft}
                  onChange={(e) => setDeepseekApiKeyDraft(e.target.value)}
                  autoComplete="off"
                />
                <small className="admin-policy-hint">
                  {summary.deepseekConfigured
                    ? `${t('adminAiEffectsCurrentKey')}: ${summary.deepseekKeyPreview}`
                    : t('adminAiEffectsNoKey')}
                </small>
              </label>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminAiEffectsSave')}
                </button>
                <button className="btn" disabled={saving || !summary.deepseekConfigured} onClick={() => void handleClearDeepseekKey()}>
                  {t('adminAiEffectsClearKey')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminAiEffectsGrokHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {summary && (
            <>
              <label className="admin-policy-row">
                <span>{t('adminAiEffectsGrokApiKey')}</span>
                <input
                  type="password"
                  className="auth-input"
                  placeholder={summary.grokConfigured ? summary.grokKeyPreview ?? '' : t('adminAiEffectsApiKeyPlaceholder')}
                  value={grokApiKeyDraft}
                  onChange={(e) => setGrokApiKeyDraft(e.target.value)}
                  autoComplete="off"
                />
                <small className="admin-policy-hint">
                  {summary.grokConfigured
                    ? `${t('adminAiEffectsCurrentKey')}: ${summary.grokKeyPreview}`
                    : t('adminAiEffectsNoKey')}
                </small>
              </label>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminAiEffectsSave')}
                </button>
                <button className="btn" disabled={saving || !summary.grokConfigured} onClick={() => void handleClearGrokKey()}>
                  {t('adminAiEffectsClearKey')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {summary && (
        <AiModelCatalogSection
          defaultModelId={summary.effectModelId}
          onDefaultChanged={(id) => setSummary((prev) => (prev ? { ...prev, effectModelId: id || null } : prev))}
        />
      )}

      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminAiEffectsCreditsHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {summary && (
            <>
              <label className="admin-policy-row">
                <span>{t('adminAiEffectsDailyCreditGrant')}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="auth-input"
                  value={dailyCreditGrantDraft}
                  onChange={(e) => setDailyCreditGrantDraft(e.target.value)}
                />
                <small className="admin-policy-hint">{t('adminAiEffectsDailyCreditGrantHint')}</small>
              </label>

              <label className="admin-policy-row">
                <span>{t('adminAiEffectsCreditValueUsd')}</span>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  className="auth-input"
                  value={creditValueUsdDraft}
                  onChange={(e) => setCreditValueUsdDraft(e.target.value)}
                />
                <small className="admin-policy-hint">{t('adminAiEffectsCreditValueUsdHint')}</small>
              </label>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminAiEffectsSave')}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </TabContentBlock>
  );
}
