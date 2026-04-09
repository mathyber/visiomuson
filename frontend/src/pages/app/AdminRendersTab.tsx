import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { api, type AdminRenderListItem } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import Loader from '../../components/Loader.js';

const PAGE_SIZE = 50;

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatElapsed(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(safeMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function statusLabel(item: AdminRenderListItem, t: (key: import('../../i18n/index.js').TranslationKey) => string): string {
  switch (item.status) {
    case 'queued':
      return t('renderStatusQueued');
    case 'processing':
      return t('renderStatusProcessing');
    case 'done':
      return t('renderStatusDone');
    case 'error':
      return t('renderStatusError');
    case 'cancelled':
      return t('renderStatusCancelled');
    default:
      return item.status;
  }
}

function statusTone(status: AdminRenderListItem['status']): string {
  if (status === 'processing') return 'admin-renders-badge--active';
  if (status === 'queued') return 'admin-renders-badge--queued';
  if (status === 'error') return 'admin-renders-badge--error';
  if (status === 'cancelled') return 'admin-renders-badge--cancelled';
  return 'admin-renders-badge--done';
}

function elapsedLabel(item: AdminRenderListItem, now: number, t: (key: import('../../i18n/index.js').TranslationKey) => string): string {
  if (item.status === 'queued') {
    return `${t('adminRendersQueuedFor')} ${formatElapsed(now - item.createdAt)}`;
  }
  if (item.status === 'processing') {
    return `${t('adminRendersRunningFor')} ${formatElapsed(now - (item.startedAt ?? item.createdAt))}`;
  }
  if (item.completedAt) {
    const base = item.startedAt ?? item.createdAt;
    return `${t('adminRendersTook')} ${formatElapsed(item.completedAt - base)}`;
  }
  return formatElapsed(now - item.createdAt);
}

export default function AdminRendersTab() {
  const { t } = useT();
  const [items, setItems] = useState<AdminRenderListItem[]>([]);
  const [clock, setClock] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<AdminRenderListItem[]>([]);
  const loadInFlightRef = useRef(false);

  const loadRenders = useCallback(async (options?: { cursor?: string | null; silent?: boolean; limit?: number }) => {
    const cursor = options?.cursor ?? null;
    const silent = options?.silent ?? false;
    const limit = options?.limit ?? PAGE_SIZE;
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;

    if (cursor) setLoadingMore(true);
    else if (!silent) setLoading(true);

    try {
      const page = await api.admin.listRenders({ cursor, limit });
      const pageItems = page.items;
      setItems((prev) => {
        let nextItems: AdminRenderListItem[];
        if (cursor) {
          nextItems = [...prev, ...pageItems];
        } else if (silent && prev.length > 0) {
          const refreshedIds = new Set(pageItems.map((item) => item.id));
          nextItems = [...pageItems, ...prev.filter((item) => !refreshedIds.has(item.id))];
        } else {
          nextItems = pageItems;
        }
        itemsRef.current = nextItems;
        return nextItems;
      });
      setNextCursor(page.nextCursor);
      setError('');
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : t('adminRendersLoadFailed'));
      }
    } finally {
      loadInFlightRef.current = false;
      if (!silent) setLoading(false);
      setLoadingMore(false);
    }
  }, [t]);

  useEffect(() => {
    void loadRenders();
    const interval = setInterval(() => {
      const visibleCount = Math.max(itemsRef.current.length, PAGE_SIZE);
      void loadRenders({ silent: true, limit: visibleCount });
    }, 8_000);
    const clockInterval = setInterval(() => {
      setClock(Date.now());
    }, 5_000);
    return () => {
      clearInterval(interval);
      clearInterval(clockInterval);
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

  const summary = useMemo(() => {
    const active = items.filter((item) => item.status === 'queued' || item.status === 'processing').length;
    const queued = items.filter((item) => item.status === 'queued').length;
    const processing = items.filter((item) => item.status === 'processing').length;
    const users = new Set(items.map((item) => item.userId ?? item.userEmail ?? item.id)).size;
    return { active, queued, processing, users };
  }, [items]);

  const handleStop = async (jobId: string) => {
    setStoppingId(jobId);
    setError('');
    try {
      await api.admin.cancelRender(jobId);
      await loadRenders({ silent: true, limit: Math.max(itemsRef.current.length, PAGE_SIZE) });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminRendersStopFailed'));
    } finally {
      setStoppingId(null);
    }
  };

  if (loading) {
    return (
      <div className="dashboard-empty">
        <Loader label={t('loading')} />
      </div>
    );
  }

  return (
    <div className="dashboard admin-renders-tab">
      <div className="dashboard-header admin-renders-header">
        <div className="admin-renders-heading">
          <h1 className="dashboard-title">{t('adminRendersTitle')}</h1>
          <p className="admin-renders-subtitle">{t('adminRendersSubtitle')}</p>
        </div>
        <button className="btn" onClick={() => void loadRenders({ limit: Math.max(itemsRef.current.length, PAGE_SIZE) })}>
          {t('adminRendersRefresh')}
        </button>
      </div>

      <div className="admin-renders-summary">
        <span className="admin-renders-summary-pill">{t('adminRendersTotal')}: {items.length}</span>
        <span className="admin-renders-summary-pill">{t('adminRendersActive')}: {summary.active}</span>
        <span className="admin-renders-summary-pill">{t('adminRendersQueued')}: {summary.queued}</span>
        <span className="admin-renders-summary-pill">{t('adminRendersProcessing')}: {summary.processing}</span>
        <span className="admin-renders-summary-pill">{t('adminRendersUsers')}: {summary.users}</span>
      </div>

      {error && <div className="auth-error">{error}</div>}

      {!loading && items.length === 0 && (
        <div className="dashboard-empty">{t('adminRendersNoJobs')}</div>
      )}

      {items.length > 0 && (
        <>
          <div className="admin-renders-list">
            {items.map((item) => {
              const technical = item.technical.filter(Boolean);
              return (
                <article key={item.id} className="admin-renders-card">
                  <div className="admin-renders-card-top">
                    <div className="admin-renders-card-title">
                      <span className="admin-renders-user" title={item.userEmail ?? undefined}>
                        {item.userEmail ?? t('adminRendersUnknownUser')}
                      </span>
                      <span className="admin-renders-project" title={item.projectName ?? undefined}>
                        {item.projectName ?? t('untitledProject')}
                      </span>
                    </div>
                    <span className={`admin-renders-badge ${statusTone(item.status)}`}>
                      {statusLabel(item, t)}
                    </span>
                  </div>

                  <div className="admin-renders-meta">
                    <span>{t('adminRendersCreated')}: {formatDateTime(item.createdAt)}</span>
                    <span>{elapsedLabel(item, clock, t)}</span>
                    <span>{t('adminRendersProgress')}: {Math.max(0, Math.min(100, Math.round(item.progress)))}%</span>
                  </div>

                  <div className="admin-renders-progress">
                    <div className="export-progress-bar">
                      <div className="export-progress-fill" style={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }} />
                    </div>
                  </div>

                  {technical.length > 0 && (
                    <div className="admin-renders-tech">
                      <div className="admin-renders-tech-label">{t('adminRendersTechnical')}</div>
                      <div className="renders-technical-pills">
                        {technical.map((part) => (
                          <span key={part} className="renders-technical-pill">{part}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="admin-renders-actions">
                    {item.canCancel ? (
                      <button
                        className="btn admin-renders-stop-btn"
                        disabled={stoppingId === item.id}
                        onClick={() => void handleStop(item.id)}
                      >
                        {t('adminRendersStopBtn')}
                      </button>
                    ) : null}
                  </div>
                </article>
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
    </div>
  );
}
