import { useState, useEffect, useRef } from 'react';
import { api, type User, type Project } from '../api/client.js';
import { useT } from '../i18n/index.js';

interface Props {
  user: User | null;
  currentProject: Project | null;
  onProjectLoad: (project: Project) => void;
  onProjectSave: (name: string) => Promise<void>;
  onAuthRequest: () => void;
}

export default function ProjectPanel({ user, currentProject, onProjectLoad, onProjectSave, onAuthRequest }: Props) {
  const { t } = useT();

  const [projects, setProjects] = useState<Project[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameEditing, setNameEditing] = useState(false);
  const [nameValue, setNameValue] = useState(currentProject?.name ?? t('untitledProject'));
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Keep local name in sync if project changes externally
  useEffect(() => {
    setNameValue(currentProject?.name ?? t('untitledProject'));
  }, [currentProject, t]);

  useEffect(() => {
    if (!user) { setProjects([]); return; }
    setLoadingList(true);
    api.projects.list()
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }, [user]);

  const handleNameBlur = () => {
    setNameEditing(false);
    const trimmed = nameValue.trim() || t('untitledProject');
    setNameValue(trimmed);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') nameInputRef.current?.blur();
    if (e.key === 'Escape') {
      setNameValue(currentProject?.name ?? t('untitledProject'));
      setNameEditing(false);
    }
  };

  const handleSave = async () => {
    if (!user) { onAuthRequest(); return; }
    setSaving(true);
    try {
      await onProjectSave(nameValue.trim() || t('untitledProject'));
      // Refresh list after save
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
  };

  return (
    <div className="project-panel">
      <div className="sb-label">{t('projectMode')}</div>

      <div className="project-name-row">
        {nameEditing ? (
          <input
            ref={nameInputRef}
            className="project-name-input"
            value={nameValue}
            autoFocus
            onChange={e => setNameValue(e.target.value)}
            onBlur={handleNameBlur}
            onKeyDown={handleNameKeyDown}
          />
        ) : (
          <span
            className="project-name-display"
            title={t('clickToRename')}
            onClick={() => setNameEditing(true)}
          >
            {nameValue}
          </span>
        )}
      </div>

      <div className="sb-row">
        <button
          className="btn-full"
          disabled={saving || !user}
          title={!user ? t('loginToSave') : undefined}
          onClick={handleSave}
        >
          {saving ? '…' : t('saveProject')}
        </button>
        {!user && (
          <button onClick={onAuthRequest} title={t('login')}>
            {t('login')}
          </button>
        )}
      </div>

      {user && (
        <div className="project-list">
          {loadingList && <div className="project-list-empty">…</div>}
          {!loadingList && projects.length === 0 && (
            <div className="project-list-empty">{t('noProjects')}</div>
          )}
          {projects.map(p => (
            <button
              key={p.id}
              className={`project-list-item${currentProject?.id === p.id ? ' active' : ''}`}
              onClick={() => handleLoad(p)}
              title={p.name}
            >
              <span className="project-list-item-name">{p.name}</span>
              <span className="project-list-item-date">
                {new Date(p.updatedAt).toLocaleDateString()}
              </span>
            </button>
          ))}
        </div>
      )}

      {!user && (
        <div className="project-list-hint">{t('loginToSave')}</div>
      )}
    </div>
  );
}
