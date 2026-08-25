import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus, Music, Clock, Trash2, Copy, Layers, Sparkles } from 'lucide-react';
import { api, type ProjectSummary } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Loader from '../../components/Loader.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));
const PAGE_SIZE = 24;

export default function ProjectsTab() {
  const { t } = useT();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user } = useAuth();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [copyingProjectId, setCopyingProjectId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const loadInFlightRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadProjects = useCallback(async (cursor?: string | null) => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    if (cursor) setLoadingMore(true);
    else setLoading(true);

    try {
      const page = await api.projects.listPage({ cursor, limit: PAGE_SIZE });
      setProjects(prev => cursor ? [...prev, ...page.items] : page.items);
      setNextCursor(page.nextCursor);
    } catch {
      showToast(t('projectLoadFailed'), 'error');
    } finally {
      loadInFlightRef.current = false;
      setLoading(false);
      setLoadingMore(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    void loadProjects(null);
  }, [loadProjects]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !nextCursor || loading || loadingMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        void loadProjects(nextCursor);
      }
    }, { rootMargin: '320px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadProjects, loading, loadingMore, nextCursor]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => projects.some((p) => p.id === id)));
      return next.size === prev.size ? prev : next;
    });
  }, [projects]);

  const handleOpen = (id: string) => navigate(`/projects/${id}`);
  const handleNewProject = () => navigate('/projects/new');
  const handleQuickCreate = () => navigate('/projects/new/quick');
  const handleMiddleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1) e.preventDefault();
  };
  const handleMiddleClickOpen = (id: string) => (e: React.MouseEvent) => {
    if (e.button === 1) {
      e.preventDefault();
      window.open(`/projects/${id}`, '_blank', 'noopener');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.projects.delete(deleteTarget.id);
      setProjects(prev => prev.filter(p => p.id !== deleteTarget.id));
    } catch {
      showToast(t('projectDeleteFailed'), 'error');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleCopyProject = async (project: ProjectSummary) => {
    if (copyingProjectId) return;
    setCopyingProjectId(project.id);
    try {
      const copied = await api.projects.copy(project.id);
      navigate(`/projects/${copied.id}`);
    } catch {
      showToast(t('projectCopyFailed'), 'error');
    } finally {
      setCopyingProjectId(null);
    }
  };

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((v) => !v);
    setSelectedIds(new Set());
  }, []);

  const toggleItemSelected = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => (prev.size === projects.length ? new Set() : new Set(projects.map((p) => p.id))));
  }, [projects]);

  const handleBulkDeleteConfirm = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkDeleting(true);
    const failedIds: string[] = [];
    for (const id of ids) {
      try {
        await api.projects.delete(id);
      } catch {
        failedIds.push(id);
      }
    }
    const failedSet = new Set(failedIds);
    setProjects((prev) => prev.filter((p) => !ids.includes(p.id) || failedSet.has(p.id)));
    setSelectedIds(new Set(failedIds));
    if (failedIds.length > 0) {
      showToast(t('bulkDeleteSelectedFailed'), 'error');
    } else {
      setSelectionMode(false);
    }
    setBulkDeleting(false);
    setBulkDeleteOpen(false);
  }, [selectedIds, showToast, t]);

  return (
    <TabContentBlock
      label="myProjects"
      loading={loading}
      onClickButton={projects.length > 0 && !selectionMode ? toggleSelectionMode : undefined}
      buttonLabel={projects.length > 0 && !selectionMode ? 'bulkSelectMode' : undefined}
    >
      <>
        {selectionMode && (
          <div className="bulk-toolbar">
            <label className="bulk-select-all">
              <input
                type="checkbox"
                checked={projects.length > 0 && selectedIds.size === projects.length}
                onChange={toggleSelectAll}
              />
              {t('bulkSelectAll')}
            </label>
            <span className="bulk-selected-count">
              {t('bulkSelectedCount').replace('{count}', String(selectedIds.size))}
            </span>
            <div className="bulk-actions">
              <button type="button" className="btn" onClick={toggleSelectionMode}>
                {t('cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={selectedIds.size === 0}
                onClick={() => setBulkDeleteOpen(true)}
              >
                {t('bulkDeleteSelectedBtn').replace('{count}', String(selectedIds.size))}
              </button>
            </div>
          </div>
        )}
        <div className="dashboard-grid">
          {!selectionMode && (
            <div
              className="project-card project-card--new"
              onClick={handleNewProject}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && handleNewProject()}
            >
              <FilePlus size={24} strokeWidth={1.4} />
              <span>{t('newProject')}</span>
            </div>
          )}

          {/* Experimental (CLAUDE.md-adjacent quickCreate/): same "Experimental features" gate as
              the AI Story tab (AppPage.tsx) — hidden until an admin grants batchPipelineEnabled. */}
          {!selectionMode && user?.batchPipelineEnabled === true && (
            <div
              className="project-card project-card--new"
              onClick={handleQuickCreate}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && handleQuickCreate()}
            >
              <Sparkles size={24} strokeWidth={1.4} />
              <span>{t('quickCreateEntryButton')}</span>
            </div>
          )}

          {projects.map(p => (
            <div
              key={p.id}
              className={`project-card${selectionMode && selectedIds.has(p.id) ? ' project-card--selected' : ''}`}
              onClick={() => selectionMode ? toggleItemSelected(p.id) : handleOpen(p.id)}
              onMouseDown={selectionMode ? undefined : handleMiddleMouseDown}
              onAuxClick={selectionMode ? undefined : handleMiddleClickOpen(p.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && (selectionMode ? toggleItemSelected(p.id) : handleOpen(p.id))}
            >
              {selectionMode && (
                <div className="project-card-select-checkbox" onClick={e => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="bulk-select-checkbox"
                    checked={selectedIds.has(p.id)}
                    onChange={() => toggleItemSelected(p.id)}
                    aria-label={p.name || t('untitledProject')}
                  />
                </div>
              )}
              {p.thumbnailUrl && (
                <img
                  className="project-card-thumb"
                  src={p.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              )}
              {p.isLayerComposition && (
                <div className="project-card-badge">
                  <Layers size={11} />
                  <span>{t('layerCompositionBadge')}</span>
                </div>
              )}
              <div className="project-card-body">
                <div className="project-card-name">{p.name || t('untitledProject')}</div>
                {p.audioFileName && (
                  <div className="project-card-meta">
                    <Music size={12} />
                    <span>{p.audioFileName}</span>
                  </div>
                )}
              </div>
              <div className="project-card-footer">
                <div className="project-card-meta">
                  <Clock size={12} />
                  <span>{formatDateTime(p.updatedAt)}</span>
                </div>
                {!selectionMode && (
                  <div className="project-card-actions">
                    <button
                      className="project-card-delete project-card-copy btn-icon"
                      title={t('copyProjectTitle')}
                      onClick={e => {
                        e.stopPropagation();
                        void handleCopyProject(p);
                      }}
                      disabled={Boolean(copyingProjectId)}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      className="project-card-delete btn-icon"
                      title={t('deleteProjectTitle')}
                      onClick={e => { e.stopPropagation(); setDeleteTarget(p); }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {(loadingMore || nextCursor) && (
          <div className="dashboard-load-more">
            {loadingMore && <Loader label={t('loading')} compact />}
            <div ref={sentinelRef} className="dashboard-sentinel" aria-hidden="true" />
          </div>
        )}
      </>
      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('deleteProjectTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('deleteProjectWarning')}
              context={deleteTarget.name || t('untitledProject')}
              confirmLabel={t('deleteProjectConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={handleDeleteConfirm}
            />
          </Modal>
        </Suspense>
      )}
      {bulkDeleteOpen && (
        <Suspense fallback={null}>
          <Modal title={t('deleteProjectSelectedTitle')} onClose={() => { if (!bulkDeleting) setBulkDeleteOpen(false); }}>
            <DangerConfirmContent
              warning={t('deleteProjectSelectedWarning').replace('{count}', String(selectedIds.size))}
              confirmLabel={t('bulkDeleteSelectedBtn').replace('{count}', String(selectedIds.size))}
              cancelLabel={t('cancel')}
              confirmDisabled={bulkDeleting}
              onCancel={() => setBulkDeleteOpen(false)}
              onConfirm={() => void handleBulkDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}
