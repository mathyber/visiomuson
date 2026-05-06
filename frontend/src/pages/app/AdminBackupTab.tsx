import { useState } from 'react';
import { api, type AdminBackupResult } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatBytes } from '../../utils/formatBytes.js';

function formatDateTime(value: number): string {
  return new Date(value).toLocaleString();
}

export default function AdminBackupTab() {
  const { t } = useT();
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [result, setResult] = useState<AdminBackupResult | null>(null);

  const handleRequestCode = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.requestBackupCode();
      setExpiresAt(response.expiresAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminBackupRequestFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateBackup = async () => {
    const normalized = code.trim();
    if (!/^\d{6}$/.test(normalized)) {
      setError(t('adminBackupCodeInvalid'));
      return;
    }

    setCreating(true);
    setError('');
    try {
      const response = await api.admin.createBackup(normalized);
      setResult(response.backup);
      setCode('');
      setExpiresAt(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminBackupCreateFailed'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <TabContentBlock
      label="adminBackupTitle"
      description={t('adminBackupSubtitle')}
      loading={false}
      error={error}
    >
      <div className="admin-backup-panel">
        <p className="admin-backup-note">{t('adminBackupScope')}</p>

        <div className="admin-backup-actions">
          <button
            className="btn"
            onClick={() => void handleRequestCode()}
            disabled={loading || creating}
          >
            {t('adminBackupSendCode')}
          </button>
        </div>

        {expiresAt && (
          <p className="admin-backup-note admin-backup-note--ok">
            {t('adminBackupCodeSent')} {formatDateTime(expiresAt)}
          </p>
        )}

        {expiresAt && (
          <>
            <label className="admin-backup-label" htmlFor="admin-backup-code">
              {t('adminBackupCodeLabel')}
            </label>
            <div className="admin-backup-actions">
              <input
                id="admin-backup-code"
                className="auth-input admin-backup-code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                placeholder="000000"
              />
              <button
                className="btn"
                onClick={() => void handleCreateBackup()}
                disabled={creating || loading}
              >
                {creating ? t('adminBackupCreating') : t('adminBackupCreateNow')}
              </button>
            </div>
          </>
        )}

        {result && (
          <div className="admin-backup-result">
            <h3>{t('adminBackupLastResult')}</h3>
            <div className="admin-backup-actions">
              <a
                className="btn"
                href={api.admin.downloadBackupUrl(result.backupId)}
                download={`${result.backupId}.tar.gz`}
              >
                {t('adminBackupDownload')}
              </a>
            </div>
            <ul>
              <li>{t('adminBackupResultId')}: {result.backupId}</li>
              <li>{t('adminBackupResultCreated')}: {formatDateTime(result.createdAt)}</li>
              <li>{t('adminBackupResultPath')}: <code>{result.backupDir}</code></li>
              <li>{t('adminBackupResultDb')}: {formatBytes(result.dbBytes)}</li>
              <li>{t('adminBackupResultUploads')}: {formatBytes(result.uploadsBytes)}</li>
              <li>{t('adminBackupResultTotal')}: {formatBytes(result.totalBytes)}</li>
              <li>{t('adminBackupResultFiles')}: {result.filesCount}</li>
            </ul>
          </div>
        )}
      </div>
    </TabContentBlock>
  );
}
