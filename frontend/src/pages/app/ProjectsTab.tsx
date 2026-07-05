import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus, Music, Clock, Trash2, Copy, Layers } from 'lucide-react';
import { api, type ProjectSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Loader from '../../components/Loader.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatDashboardDate, formatDashboardTime } from '../../utils/dashboardLocaleDates.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));
const PAGE_SIZE = 24;

export default function ProjectsTab() {
  const { t } = useT();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [copyingProjectId, setCopyingProjectId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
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

  const handleOpen = (id: string) => navigate(`/projects/${id}`);
  const handleNewProject = () => navigate('/projects/new');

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

  return (
    <TabContentBlock
      label="myProjects"
      loading={loading}
    >
      <>
        <div className="dashboard-grid">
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

          {projects.map(p => (
            <div
              key={p.id}
              className="project-card"
              onClick={() => handleOpen(p.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && handleOpen(p.id)}
            >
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
                  <span>{formatDashboardDate(p.updatedAt)}, {formatDashboardTime(p.updatedAt)}</span>
                </div>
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
    </TabContentBlock>
  );
}
