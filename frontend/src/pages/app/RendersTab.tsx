import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Download, Trash2, Film } from 'lucide-react';
import { api, type RenderListItem } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Loader from '../../components/Loader.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));
const PAGE_SIZE = 24;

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

function formatTechnicalParts(parts: string[]) {
  return parts.filter(Boolean);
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
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RenderListItem | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<RenderListItem[]>([]);
  const loadInFlightRef = useRef(false);

  const keepVisibleItems = useCallback((list: RenderListItem[]) => (
    list.filter((item) => item.status === 'queued' || item.status === 'processing' || (item.status === 'done' && item.hasOutput))
  ), []);

  const loadRenders = useCallback(async (options?: { cursor?: string | null; silent?: boolean; limit?: number }) => {
    const cursor = options?.cursor ?? null;
    const silent = options?.silent ?? false;
    const limit = options?.limit ?? PAGE_SIZE;
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;

    if (cursor) setLoadingMore(true);
    else if (!silent) setLoading(true);

    try {
      const page = await api.render.listPage({ cursor, limit });
      const visibleItems = keepVisibleItems(page.items);
      setItems(prev => {
        const nextItems = cursor ? [...prev, ...visibleItems] : visibleItems;
        itemsRef.current = nextItems;
        return nextItems;
      });
      setNextCursor(page.nextCursor);
    } catch {
      if (!silent) showToast(t('renderLoadFailed'), 'error');
    } finally {
      loadInFlightRef.current = false;
      if (!silent) setLoading(false);
      setLoadingMore(false);
    }
  }, [keepVisibleItems, showToast, t]);

  useEffect(() => {
    void loadRenders();
    const interval = setInterval(() => {
      const visibleCount = Math.max(itemsRef.current.length, PAGE_SIZE);
      void loadRenders({ silent: true, limit: visibleCount });
    }, 10_000);
    return () => {
      clearInterval(interval);
    };
  }, [loadRenders]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !nextCursor || loading || loadingMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        void loadRenders({ cursor: nextCursor });
      }
    }, { rootMargin: '320px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadRenders, loading, loadingMore, nextCursor]);

  const now = Date.now();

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

      {loading && (
        <div className="dashboard-empty">
          <Loader label={t('loading')} />
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="dashboard-empty">{t('noRenders')}</div>
      )}

      {!loading && items.length > 0 && (
        <>
          <div className="renders-list">
            {items.map((item) => {
              const isActive = item.status === 'queued' || item.status === 'processing';
              const isReady = item.status === 'done' && item.hasOutput;
              const expiresInMs = item.outputExpiresAt ? (item.outputExpiresAt - now) : null;
              const activeLabel = statusLabel(item, t);
              const technical = formatTechnicalParts(item.technical ?? []);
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

                    {technical.length > 0 && (
                      <div className="renders-technical">
                        <div className="renders-technical-pills">
                          {technical.map((part) => (
                            <span key={part} className="renders-technical-pill">{part}</span>
                          ))}
                        </div>
                      </div>
                    )}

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
          {(loadingMore || nextCursor) && (
            <div className="dashboard-load-more">
              {loadingMore && <Loader label={t('loading')} compact />}
              <div ref={sentinelRef} className="dashboard-sentinel" aria-hidden="true" />
            </div>
          )}
        </>
      )}

      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('renderDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('renderDeleteWarning')}
              context={deleteTarget.projectName || t('untitledProject')}
              confirmLabel={t('renderDeleteConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deletingId === deleteTarget.id}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteOutput(deleteTarget.id)}
            />
          </Modal>
        </Suspense>
      )}
    </div>
  );
}
