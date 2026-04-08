import { lazy, Suspense, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus, Music, Clock, Trash2 } from 'lucide-react';
import { api, type ProjectSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import Loader from '../../components/Loader.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: '2-digit', minute: '2-digit',
  });
}

export default function ProjectsTab() {
  const { t } = useT();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api.projects.list()
      .then(list => setProjects([...list].reverse()))
      .catch(() => showToast(t('saveError'), 'error'))
      .finally(() => setLoading(false));
  }, []);

  const handleOpen = (id: string) => navigate(`/projects/${id}`);
  const handleNewProject = () => navigate('/new');

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.projects.delete(deleteTarget.id);
      setProjects(prev => prev.filter(p => p.id !== deleteTarget.id));
    } catch {
      showToast(t('saveError'), 'error');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1 className="dashboard-title">{t('myProjects')}</h1>
      </div>

      {loading && (
        <div className="dashboard-empty">
          <Loader label={t('loading')} />
        </div>
      )}

      {!loading && (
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
                  <span>{formatDate(p.updatedAt)}, {formatTime(p.updatedAt)}</span>
                </div>
                <button
                  className="project-card-delete btn-icon"
                  title={t('deleteProjectTitle')}
                  onClick={e => { e.stopPropagation(); setDeleteTarget(p); }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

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
    </div>
  );
}
