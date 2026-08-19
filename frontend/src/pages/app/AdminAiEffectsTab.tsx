import { useEffect, useState } from 'react';
import { api, type AiEffectsSettingsSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

export default function AdminAiEffectsTab() {
  const { t } = useT();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<AiEffectsSettingsSummary | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [modelDraft, setModelDraft] = useState('');
  const [reasoningEffortDraft, setReasoningEffortDraft] = useState('');
  const [dailyCreditGrantDraft, setDailyCreditGrantDraft] = useState('');
  const [creditValueUsdDraft, setCreditValueUsdDraft] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await api.admin.getAiEffectsSettings();
      setSummary(next);
      setModelDraft(next.model);
      setReasoningEffortDraft(next.reasoningEffort ?? '');
      setDailyCreditGrantDraft(String(next.dailyCreditGrant));
      setCreditValueUsdDraft(String(next.creditValueUsd));
      setApiKeyDraft('');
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
        model?: string;
        reasoningEffort?: string | null;
        dailyCreditGrant?: number;
        creditValueUsd?: number;
      } = {};
      if (apiKeyDraft.trim()) patch.apiKey = apiKeyDraft.trim();
      if (summary && modelDraft.trim() && modelDraft.trim() !== summary.model) patch.model = modelDraft.trim();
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
      const next = await api.admin.updateAiEffectsSettings(patch);
      setSummary(next);
      setModelDraft(next.model);
      setReasoningEffortDraft(next.reasoningEffort ?? '');
      setDailyCreditGrantDraft(String(next.dailyCreditGrant));
      setCreditValueUsdDraft(String(next.creditValueUsd));
      setApiKeyDraft('');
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

  const dirty = Boolean(apiKeyDraft.trim())
    || (summary !== null && modelDraft.trim() !== '' && modelDraft.trim() !== summary.model)
    || (summary !== null && reasoningEffortDraft.trim() !== (summary.reasoningEffort ?? ''))
    || (summary !== null && dailyCreditGrantDraft !== String(summary.dailyCreditGrant))
    || (summary !== null && creditValueUsdDraft !== String(summary.creditValueUsd));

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
                    ? `${t('adminAiEffectsCurrentKey')}: ${summary.keyPreview}${summary.usingEnvFallback ? ` (${t('adminAiEffectsFromEnv')})` : ''}`
                    : t('adminAiEffectsNoKey')}
                </small>
              </label>

              <label className="admin-policy-row">
                <span>{t('adminAiEffectsModel')}</span>
                <input
                  type="text"
                  className="auth-input"
                  value={modelDraft}
                  onChange={(e) => setModelDraft(e.target.value)}
                />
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
