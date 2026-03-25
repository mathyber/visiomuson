import { useState, useEffect, useRef } from 'react';
import { FilePlus, Save, LogIn, LogOut, X, FolderOpenDot } from 'lucide-react';
import { api, type User, type Project } from '../api/client.js';
import { isLang, langObjects, useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import type { RenderJobState } from '../App.js';

interface TopBarProps {
  user: User | null;
  onAuthRequest: () => void;
  currentProject: Project | null;
  onProjectLoad: (project: Project) => void;
  onProjectSave: (name: string) => Promise<void>;
  onProjectClear: () => void;
  renderState: RenderJobState;
}

export default function TopBar({
  user,
  onAuthRequest,
  currentProject,
  onProjectLoad,
  onProjectSave,
  onProjectClear,
  renderState,
}: TopBarProps) {
  const { lang, setLang, t } = useT();
  const { logout } = useAuth();

  const [projects, setProjects] = useState<Project[]>([]);
  const projectsReversed = [...projects].reverse();
  const [loadingList, setLoadingList] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [nameValue, setNameValue] = useState(currentProject?.name ?? t('untitledProject'));
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Keep local name in sync when project changes externally
  useEffect(() => {
    setNameValue(currentProject?.name ?? t('untitledProject'));
  }, [currentProject, t]);

  // Load project list when user changes
  useEffect(() => {
    if (!user) { setProjects([]); return; }
    setLoadingList(true);
    api.projects.list()
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }, [user]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!projectsOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setProjectsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [projectsOpen]);

  const handleNameBlur = () => {
    const trimmed = nameValue.trim() || t('untitledProject');
    setNameValue(trimmed);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') nameInputRef.current?.blur();
    if (e.key === 'Escape') {
      setNameValue(currentProject?.name ?? t('untitledProject'));
    }
  };

  const handleSave = async () => {
    if (!user) { onAuthRequest(); return; }
    setSaving(true);
    try {
      await onProjectSave(nameValue.trim() || t('untitledProject'));
      const updated = await api.projects.list();
      setProjects(updated);
    } catch {
      // Error is handled upstream
    } finally {
      setSaving(false);
    }
  };

  const handleLoad = (project: Project) => {
    onProjectLoad(project);
    setNameValue(project.name);
    setProjectsOpen(false);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (deletingId) return;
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

  const handleNewProject = () => {
    onProjectClear();
    setProjectsOpen(false);
  };

  return (
    <div id="topbar">
      <a href="/" id="topbar-logo">visiomusonica</a>

      <div className="topbar-sep" />
      <div className="topbar-project-name-wrap">
        <div className="topbar-projects-wrap" ref={dropdownRef}>
          <button className='btn-icon' onClick={() => setProjectsOpen(o => !o)} title={t('openProject')}>
            <FolderOpenDot size={15} />
          </button>

          {projectsOpen && (
            <div className="topbar-dropdown">
              {loadingList && (
                <div className="topbar-dropdown-empty">…</div>
              )}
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
                    onClick={() => handleLoad(p)}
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
                    onClick={(e) => handleDelete(e, p.id)}
                    title={t('removeLayer')}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <button className="btn-icon" onClick={handleNewProject} title={t('newProject')}>
          <FilePlus size={15} />
        </button>
        <button
          className="btn-icon"
          disabled={saving || !user}
          title={!user ? t('loginToSave') : t('saveProject')}
          onClick={handleSave}
        >
          <Save size={15} />
        </button>
      </div>
      <div className="topbar-project-name-wrap">
        <input
          ref={nameInputRef}
          className="topbar-project-name-input"
          value={nameValue}
          onChange={e => setNameValue(e.target.value)}
          onBlur={handleNameBlur}
          onKeyDown={handleNameKeyDown}
        />
      </div>

      {renderState.phase === 'rendering' && (
        <div className="topbar-render-badge">
          <span className="topbar-render-spinner" />
          {Math.round(renderState.progress)}%
        </div>
      )}
      {renderState.phase === 'done' && (
        <div className="topbar-render-badge topbar-render-badge--done">
          ✓ {t('exportDone')}
        </div>
      )}
      {renderState.phase === 'error' && (
        <div className="topbar-render-badge topbar-render-badge--error">
          ✕ {t('exportError')}
        </div>
      )}

      <div className="topbar-right">
        <select
          className='topbar-lang-select'
          value={lang}
          onChange={(e) => {
            const value = e.currentTarget.value;
            if (isLang(value)) setLang(value);
          }}
        >
          {
            langObjects.map(({ value, label }) => (
              <option key={value} value={value}>{label}</option>
            ))
          }
        </select>

        {user ? (
          <>
            <span className="topbar-user-email" title={user.email}>{user.email}</span>
            <button className="btn-icon" title={t('logout')} onClick={() => logout()}>
              <LogOut size={15} />
            </button>
          </>
        ) : (
          <button className="btn-icon" title={t('login')} onClick={onAuthRequest}>
            <LogIn size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
