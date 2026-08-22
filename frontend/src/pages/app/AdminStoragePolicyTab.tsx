import { useEffect, useMemo, useState } from 'react';
import { api, type StoragePolicyConfig, type StoragePolicySnapshot } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

function formatBytesAsGbMb(value: number): string {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  const gb = safe / (1024 ** 3);
  const mb = safe / (1024 ** 2);
  return `${gb.toFixed(2)} GB | ${mb.toFixed(2)} MB`;
}

function policyFieldLabels(t: (key: import('../../i18n/index.js').TranslationKey) => string): Record<keyof StoragePolicyConfig, string> {
  return {
    maxStorageBytesPerUser: t('adminStorageFieldMaxBytes'),
    warnAtPercent: t('adminStorageFieldWarnPercent'),
  };
}

export default function AdminStoragePolicyTab() {
  const { t } = useT();
  const labels = useMemo(() => policyFieldLabels(t), [t]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<StoragePolicySnapshot | null>(null);
  const [draft, setDraft] = useState<StoragePolicyConfig | null>(null);

  const loadPolicy = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await api.admin.getStoragePolicy();
      setSnapshot(next);
      setDraft(next.policy);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminStorageLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPolicy();
  }, []);

  const dirty = useMemo(() => {
    if (!snapshot || !draft) return false;
    return JSON.stringify(snapshot.policy) !== JSON.stringify(draft);
  }, [draft, snapshot]);

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.updateStoragePolicy(draft);
      setSnapshot(next);
      setDraft(next.policy);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminStorageSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (!snapshot) return;
    setDraft(snapshot.policy);
    setError('');
  };

  const handleRollback = async (historyId: string) => {
    setSaving(true);
    setError('');
    try {
      const next = await api.admin.rollbackStoragePolicy(historyId);
      setSnapshot(next);
      setDraft(next.policy);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminStorageRollbackFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <TabContentBlock
      label='adminStorageTitle'
      loading={loading}
      error={error}
      description={t('adminStorageSubtitle')}
      onClickButton={() => void loadPolicy()}
      buttonLabel='adminStorageRefresh'
    >
      <section className="profile-section admin-policy-section">
        <div className="profile-section-header">
          <span>{t('adminStorageLimitsHeader')}</span>
        </div>

        <div className="admin-policy-body">
          {error && <div className="auth-error">{error}</div>}

          {draft && snapshot && (
            <>
              <div className="admin-policy-grid">
                {(Object.keys(draft) as Array<keyof StoragePolicyConfig>).map((key) => {
                  const value = draft[key];
                  const envCap = key in snapshot.envCaps
                    ? snapshot.envCaps[key as keyof typeof snapshot.envCaps]
                    : null;
                  const effective = snapshot.effective[key];
                  return (
                    <label key={key} className="admin-policy-row">
                      <span>{labels[key]}</span>
                      <input
                        type="number"
                        className="auth-input"
                        value={value}
                        onChange={(event) => {
                          const next = Number(event.target.value);
                          setDraft((prev) => prev ? { ...prev, [key]: Number.isFinite(next) ? next : value } : prev);
                        }}
                      />
                      {key === 'maxStorageBytesPerUser' ? (
                        <>
                          <small className="admin-policy-hint">
                            {`${t('adminStorageEnvCap')}: ${envCap !== null ? formatBytes(envCap as number) : '-'} | ${t('adminStorageEffectiveNow')}: ${formatBytes(effective as number)}`}
                          </small>
                          <small className="admin-policy-hint">
                            {`Typed value: ${formatBytes(value as number)} | ${formatBytesAsGbMb(value as number)}`}
                          </small>
                        </>
                      ) : (
                        <small className="admin-policy-hint">
                          {`${t('adminStorageEffectiveNow')}: ${String(effective)}%`}
                        </small>
                      )}
                    </label>
                  );
                })}
              </div>

              <div className="admin-policy-actions">
                <button className="btn" disabled={saving || !dirty} onClick={() => void handleSave()}>
                  {t('adminStorageSave')}
                </button>
                <button className="btn" disabled={saving || !dirty} onClick={handleReset}>
                  {t('adminStorageReset')}
                </button>
                <span className="admin-policy-version">{t('adminStorageVersion')}: v{snapshot.version}</span>
              </div>

              <div className="admin-policy-history">
                <h3>{t('adminStorageHistoryTitle')}</h3>
                <ul>
                  {snapshot.history.map((entry) => (
                    <li key={entry.id}>
                      <span>v{entry.version} — {formatDateTime(entry.createdAt)}</span>
                      <button
                        className="btn"
                        disabled={saving}
                        onClick={() => void handleRollback(entry.id)}
                      >
                        {t('adminStorageRollbackBtn')}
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
