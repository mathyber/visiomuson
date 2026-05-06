import { useEffect, useMemo, useState } from 'react';
import { api, type RenderPolicyConfig, type RenderPolicySnapshot } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

function policyFieldLabels(t: (key: import('../../i18n/index.js').TranslationKey) => string): Record<keyof RenderPolicyConfig, string> {
  return {
    serverRenderAccess: t('adminPolicyFieldServerRenderAccess'),
    maxQueuedRenderJobsPerUser: t('adminPolicyFieldMaxQueued'),
    maxProcessingRenderJobsPerUser: t('adminPolicyFieldMaxProcessing'),
    maxRenderWidth: t('adminPolicyFieldMaxWidth'),
    maxRenderHeight: t('adminPolicyFieldMaxHeight'),
    maxRenderFps: t('adminPolicyFieldMaxFps'),
    maxRenderVideoBitrate: t('adminPolicyFieldMaxBitrate'),
    maxRecommendedFps: t('adminPolicyFieldRecommendedFps'),
    allow120FpsHint: t('adminPolicyFieldAllow120Hint'),
    allowUltraQualityHint: t('adminPolicyFieldAllowUltraHint'),
    warnComplexityScore: t('adminPolicyFieldWarnComplexity'),
    warnDurationSec: t('adminPolicyFieldWarnDuration'),
    maxDurationSec: t('adminPolicyFieldMaxDuration'),
  };
}

export default function AdminRenderPolicyTab() {
  const { t } = useT();
  const labels = useMemo(() => policyFieldLabels(t), [t]);

  const [policyLoading, setPolicyLoading] = useState(true);
  const [policySaving, setPolicySaving] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const [policySnapshot, setPolicySnapshot] = useState<RenderPolicySnapshot | null>(null);
  const [policyDraft, setPolicyDraft] = useState<RenderPolicyConfig | null>(null);

  const loadPolicy = async () => {
    setPolicyLoading(true);
    setPolicyError('');
    try {
      const snapshot = await api.admin.getRenderPolicy();
      setPolicySnapshot(snapshot);
      setPolicyDraft(snapshot.policy);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : t('adminPolicyLoadFailed'));
    } finally {
      setPolicyLoading(false);
    }
  };

  useEffect(() => {
    void loadPolicy();
  }, []);

  const policyDirty = useMemo(() => {
    if (!policySnapshot || !policyDraft) return false;
    return JSON.stringify(policySnapshot.policy) !== JSON.stringify(policyDraft);
  }, [policyDraft, policySnapshot]);

  const handlePolicySave = async () => {
    if (!policyDraft) return;
    setPolicySaving(true);
    setPolicyError('');
    try {
      const snapshot = await api.admin.updateRenderPolicy(policyDraft);
      setPolicySnapshot(snapshot);
      setPolicyDraft(snapshot.policy);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : t('adminPolicySaveFailed'));
    } finally {
      setPolicySaving(false);
    }
  };

  const handlePolicyReset = () => {
    if (!policySnapshot) return;
    setPolicyDraft(policySnapshot.policy);
    setPolicyError('');
  };

  const handlePolicyRollback = async (historyId: string) => {
    setPolicySaving(true);
    setPolicyError('');
    try {
      const snapshot = await api.admin.rollbackRenderPolicy(historyId);
      setPolicySnapshot(snapshot);
      setPolicyDraft(snapshot.policy);
    } catch (err) {
      setPolicyError(err instanceof Error ? err.message : t('adminPolicyRollbackFailed'));
    } finally {
      setPolicySaving(false);
    }
  };

  return (
    <TabContentBlock
      label='adminPolicyTitle'
      loading={policyLoading}
      error={policyError}
      description={t('adminPolicySubtitle')}
      onClickButton={() => void loadPolicy()}
      buttonLabel='adminPolicyRefresh'
    >
      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminPolicyLimitsHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {policyError && <div className="auth-error">{policyError}</div>}

          {policyDraft && policySnapshot && (
            <>
            <div className="admin-policy-grid">
              {(Object.keys(policyDraft) as Array<keyof RenderPolicyConfig>).map((key) => {
                const value = policyDraft[key];
                const envCap = key in policySnapshot.envCaps
                  ? policySnapshot.envCaps[key as keyof typeof policySnapshot.envCaps]
                  : null;
                const effective = policySnapshot.effective[key];

                if (key === 'serverRenderAccess') {
                  return (
                    <label key={key} className="admin-policy-row">
                      <span>{labels[key]}</span>
                      <select
                        className="auth-input"
                        value={String(value)}
                        onChange={(event) => {
                          const next = event.target.value as RenderPolicyConfig['serverRenderAccess'];
                          setPolicyDraft((prev) => prev ? { ...prev, serverRenderAccess: next } : prev);
                        }}
                      >
                        <option value="disabled">{t('adminPolicyServerRenderDisabled')}</option>
                        <option value="admin">{t('adminPolicyServerRenderAdmin')}</option>
                        <option value="enabled">{t('adminPolicyServerRenderEnabled')}</option>
                      </select>
                      <small className="admin-policy-hint">
                        {t('adminPolicyEffectiveNow')}: {String(effective)}
                      </small>
                    </label>
                  );
                }

                if (typeof value === 'boolean') {
                  return (
                    <label key={key} className="admin-policy-row admin-policy-row--checkbox">
                      <span>{labels[key]}</span>
                      <input
                        type="checkbox"
                        checked={value}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setPolicyDraft((prev) => prev ? { ...prev, [key]: checked } : prev);
                        }}
                      />
                    </label>
                  );
                }

                return (
                  <label key={key} className="admin-policy-row">
                    <span>{labels[key]}</span>
                    <input
                      type="number"
                      className="auth-input"
                      value={value}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setPolicyDraft((prev) => prev ? { ...prev, [key]: Number.isFinite(next) ? next : value } : prev);
                      }}
                    />
                    <small className="admin-policy-hint">
                      {envCap !== null ? `${t('adminPolicyEnvCap')}: ${envCap} • ` : ''}
                      {t('adminPolicyEffectiveNow')}: {String(effective)}
                    </small>
                  </label>
                );
              })}
            </div>

            <div className="admin-policy-actions">
              <button className="btn" disabled={policySaving || !policyDirty} onClick={() => void handlePolicySave()}>
                {t('adminPolicySave')}
              </button>
              <button className="btn" disabled={policySaving || !policyDirty} onClick={handlePolicyReset}>
                {t('adminPolicyReset')}
              </button>
              <span className="admin-policy-version">{t('adminPolicyVersion')}: v{policySnapshot.version}</span>
            </div>

            <div className="admin-policy-history">
              <h3>{t('adminPolicyHistoryTitle')}</h3>
              <ul>
                {policySnapshot.history.map((entry) => (
                  <li key={entry.id}>
                    <span>v{entry.version} — {new Date(entry.createdAt).toLocaleString()}</span>
                    <button
                      className="btn"
                      disabled={policySaving}
                      onClick={() => void handlePolicyRollback(entry.id)}
                    >
                      {t('adminPolicyRollbackBtn')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            </>
          )}
        </div>
      </section>
    </TabContentBlock>
  );
}
