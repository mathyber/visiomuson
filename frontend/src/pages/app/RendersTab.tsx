import { useEffect, useMemo, useState } from 'react';
import { Download, Trash2, Film } from 'lucide-react';
import { api } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Modal from '../../components/Modal.js';

type RenderListItem = Awaited<ReturnType<typeof api.render.list>>[number];

function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRemaining(ms: number) {
  if (ms <= 0) return '0m';
  const totalMin = Math.ceil(ms / 60_000);
  const days = Math.floor(totalMin / (24 * 60));
  const hours = Math.floor((totalMin % (24 * 60)) / 60);
  const minutes = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function statusLabel(item: RenderListItem, t: (k: 'renderStatusQueued' | 'renderStatusProcessing') => string) {
  switch (item.status) {
    case 'queued':
      return t('renderStatusQueued');
    case 'processing':
      return t('renderStatusProcessing');
    default:
      return null;
  }
}

export default function RendersTab() {
  const { t } = useT();
  const { showToast } = useToast();
  const [items, setItems] = useState<RenderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RenderListItem | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await api.render.list();
        if (!mounted) return;
        const filtered = list.filter((item) => item.status === 'queued' || item.status === 'processing' || (item.status === 'done' && item.hasOutput));
        setItems(filtered);
      } catch {
        if (!silent) showToast(t('renderLoadFailed'), 'error');
      } finally {
        if (!silent && mounted) setLoading(false);
      }
    };

    void load();
    const interval = setInterval(() => { void load(true); }, 10_000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [showToast, t]);

  const now = Date.now();
  const sortedItems = useMemo(
    () => [...items].sort((a, b) => b.createdAt - a.createdAt),
    [items],
  );

  const handleDeleteOutput = async (jobId: string) => {
    setDeletingId(jobId);
    try {
      await api.render.deleteOutput(jobId);
      setItems(prev => prev.filter(item => item.id !== jobId));
      showToast(t('renderFileDeleted'), 'success');
    } catch {
      showToast(t('renderDeleteFailed'), 'error');
    } finally {
      setDeletingId(null);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1 className="dashboard-title">{t('tabRenders')}</h1>
      </div>
      <div className="renders-info">
        <p className="renders-info-title">{t('rendersInfoTitle')}</p>
        <p>{t('rendersInfoTtl')}</p>
        <p>{t('rendersInfoRefresh')}</p>
        <p>{t('rendersInfoDelete')}</p>
      </div>

      {loading && <div className="dashboard-empty">{t('loading')}</div>}

      {!loading && sortedItems.length === 0 && (
        <div className="dashboard-empty">{t('noRenders')}</div>
      )}

      {!loading && sortedItems.length > 0 && (
        <div className="renders-list">
          {sortedItems.map((item) => {
            const isActive = item.status === 'queued' || item.status === 'processing';
            const isReady = item.status === 'done' && item.hasOutput;
            const expiresInMs = item.outputExpiresAt ? (item.outputExpiresAt - now) : null;
            const activeLabel = statusLabel(item, t);
            return (
              <div key={item.id} className="renders-item">
                <div className="renders-thumb-wrap">
                  {item.thumbnailUrl ? (
                    <img
                      className="renders-thumb"
                      src={item.thumbnailUrl}
                      alt={t('renderThumbnailAlt')}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div className="renders-thumb renders-thumb--empty" aria-label={t('renderThumbnailAlt')}>
                      <Film size={22} />
                    </div>
                  )}
                </div>

                <div className="renders-main">
                  <div className="renders-item-top">
                    <div className="renders-title">
                      {item.projectName || t('untitledProject')}
                    </div>
                    {isActive && activeLabel && (
                      <div className="renders-status renders-status--active">
                        {activeLabel}
                      </div>
                    )}
                  </div>

                  <div className="renders-meta">
                    <span>{t('renderCreatedAt')}: {formatDateTime(item.createdAt)}</span>
                    {item.completedAt && <span>{t('renderCompletedAt')}: {formatDateTime(item.completedAt)}</span>}
                  </div>

                  {isActive && (
                    <div className="renders-progress">
                      <div className="export-progress-bar">
                        <div className="export-progress-fill" style={{ width: `${Math.max(0, Math.min(100, item.progress ?? 0))}%` }} />
                      </div>
                    </div>
                  )}

                  {isReady && (
                    <>
                      {expiresInMs !== null && (
                        <div className="renders-expires">
                          {t('renderStoredFor')}: {formatRemaining(expiresInMs)}
                        </div>
                      )}
                      <div className="renders-actions">
                        <a
                          className="renders-download-btn"
                          href={api.render.downloadUrl(item.id)}
                        >
                          <Download size={14} />
                          {t('renderDownload')}
                        </a>
                        <button
                          className="project-card-delete btn-icon"
                          title={t('renderDeleteFile')}
                          disabled={deletingId === item.id}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {deleteTarget && (
        <Modal title={t('renderDeleteTitle')} onClose={() => setDeleteTarget(null)}>
          <div className="auth-form">
            <p className="auth-notice" style={{ color: 'var(--danger)', marginBottom: '12px' }}>
              {t('renderDeleteWarning')}
            </p>
            <p style={{ marginBottom: '16px', opacity: 0.8 }}>
              {deleteTarget.projectName || t('untitledProject')}
            </p>
            <button
              className="btn-full btn-danger"
              disabled={deletingId === deleteTarget.id}
              onClick={() => void handleDeleteOutput(deleteTarget.id)}
            >
              {t('renderDeleteConfirm')}
            </button>
            <button type="button" className="auth-link" onClick={() => setDeleteTarget(null)}>
              ← {t('cancel')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
