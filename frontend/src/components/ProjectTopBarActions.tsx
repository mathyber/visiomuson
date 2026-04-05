import { useState, useEffect, useRef } from 'react';
import { FilePlus, FolderOpenDot, Save, X } from 'lucide-react';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { api, type Project, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from './Toast.js';
import Modal from './Modal.js';
import { useTopBarSlot } from './TopBarSlotContext.js';
import type { RenderJobState } from '../App.js';

interface Props {
  currentProject: Project | null;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  onProjectNavigate: (id: string) => void;
  onProjectSave: (name: string) => Promise<void>;
  onProjectClear: () => void;
  renderState: RenderJobState;
  isDemo?: boolean;
  isRecording: boolean;
  recDurationMs: number;
}

function formatRecDuration(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

const RenderSpinner = ({ text }: { text: string }) => (
  <div className="badge topbar-render-badge">
    <span className="topbar-render-spinner" />
    {text}
  </div>
);

export default function ProjectTopBarActions({
  currentProject,
  projectName,
  onProjectNameChange,
  onProjectNavigate,
  onProjectSave,
  onProjectClear,
  renderState,
  isDemo,
  isRecording,
  recDurationMs,
}: Props) {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { openAuthModal } = useTopBarSlot();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const projectsReversed = [...projects].reverse();
  const [loadingList, setLoadingList] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmProject, setDeleteConfirmProject] = useState<{ id: string; name: string } | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) { setProjects([]); return; }
    setLoadingList(true);
    api.projects.list()
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }, [user]);

  useClickOutside(dropdownRef, projectsOpen, () => setProjectsOpen(false));

  const handleNameBlur = async () => {
    const trimmed = projectName.trim() || t('untitledProject');
    onProjectNameChange(trimmed);
    if (user && currentProject && trimmed !== currentProject.name) {
      setSaving(true);
      try {
        await onProjectSave(trimmed);
        const updated = await api.projects.list();
        setProjects(updated);
      } catch (err: any) {
        showToast(t(err?.message ?? 'saveError'), 'error');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') nameInputRef.current?.blur();
    if (e.key === 'Escape') onProjectNameChange(currentProject?.name ?? t('untitledProject'));
  };

  const handleSave = async () => {
    if (!user) { openAuthModal(); return; }
    setSaving(true);
    try {
      await onProjectSave(projectName.trim() || t('untitledProject'));
      const updated = await api.projects.list();
      setProjects(updated);
    } catch (err: any) {
      showToast(t(err?.message ?? 'saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLoad = (id: string) => {
    onProjectNavigate(id);
    setProjectsOpen(false);
  };

  const handleDeleteRequest = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setDeleteConfirmProject({ id, name });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirmProject) return;
    const { id } = deleteConfirmProject;
    setDeleteConfirmProject(null);
    setDeletingId(id);
    try {
      await api.projects.delete(id);
      setProjects(prev => prev.filter(p => p.id !== id));
      if (currentProject?.id === id) onProjectClear();
    } catch {
      // silently ignore
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <div className="topbar-sep" />
      <div className="topbar-project-name-wrap">
        {isRecording && (
          <div className="badge rec-badge">
            <span className="rec-indicator" />
            <span>REC</span>
            {recDurationMs > 0 && <span>{formatRecDuration(recDurationMs)}</span>}
          </div>
        )}
        {renderState.phase === 'queued' && (
          <RenderSpinner text={`#${renderState.queuePosition}`} />
        )}
        {renderState.phase === 'rendering' && (
          <RenderSpinner text={`${Math.round(renderState.progress)}%`} />
        )}
        {renderState.phase === 'done' && (
          <div className="badge topbar-render-badge topbar-render-badge--done">
            ✓ {t('exportDone')}
          </div>
        )}
        {renderState.phase === 'error' && (
          <div className="badge topbar-render-badge topbar-render-badge--error">
            ✕ {t('exportError')}
          </div>
        )}
        <div className="topbar-projects-wrap" ref={dropdownRef}>
          <button className="btn-icon" onClick={() => setProjectsOpen(o => !o)} title={t('openProject')}>
            <FolderOpenDot size={15} />
          </button>
          {projectsOpen && (
            <div className="topbar-dropdown scroll-pane">
              {loadingList && <div className="topbar-dropdown-empty">…</div>}
              {!loadingList && projects.length === 0 && (
                <div className="topbar-dropdown-empty">{t('noProjects')}</div>
              )}
              {projectsReversed.map(p => (
                <div
                  key={p.id}
                  className={`topbar-dropdown-item${currentProject?.id === p.id ? ' active' : ''}`}
                >
                  <button
                    className="topbar-dropdown-item-load"
                    onClick={() => handleLoad(p.id)}
                    title={p.name}
                  >
                    <span className="topbar-dropdown-item-name">{p.name}</span>
                    <span className="topbar-dropdown-item-date">
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </span>
                  </button>
                  <button
                    className="topbar-dropdown-item-del"
                    disabled={deletingId === p.id}
                    onClick={(e) => handleDeleteRequest(e, p.id, p.name)}
                    title={t('removeLayer')}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <button className="btn-icon" onClick={() => { onProjectClear(); setProjectsOpen(false); }} title={t('newProject')}>
          <FilePlus size={15} />
        </button>
        <button
          className="btn-icon"
          disabled={saving}
          title={!user ? t('loginToSave') : isDemo ? t('demoSaveCopy') : t('saveProject')}
          onClick={handleSave}
        >
          <Save size={15} />
        </button>
      </div>
      <div className="topbar-project-name-wrap">
        <input
          ref={nameInputRef}
          className="topbar-project-name-input"
          value={projectName || t('untitledProject')}
          onChange={e => onProjectNameChange(e.target.value)}
          onBlur={handleNameBlur}
          onKeyDown={handleNameKeyDown}
          maxLength={255}
        />
      </div>

      {deleteConfirmProject && (
        <Modal title={t('deleteProjectTitle')} onClose={() => setDeleteConfirmProject(null)}>
          <div className="auth-form">
            <p className="auth-notice" style={{ color: 'var(--danger)', marginBottom: '12px' }}>
              {t('deleteProjectWarning')}
            </p>
            <p style={{ marginBottom: '16px', opacity: 0.8 }}>«{deleteConfirmProject.name}»</p>
            <button className="btn-full btn-danger" onClick={handleDeleteConfirm}>
              {t('deleteProjectConfirm')}
            </button>
            <button type="button" className="auth-link" onClick={() => setDeleteConfirmProject(null)}>
              ← {t('cancel')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
