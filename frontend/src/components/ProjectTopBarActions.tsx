import { useState, useEffect, useRef } from 'react';
import { ChevronDown, Copy, Film, FilePlus, FolderOpenDot, Layers, Save, X } from 'lucide-react';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { api, type Project, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from './Toast.js';
import Modal from './Modal.js';
import DangerConfirmContent from './DangerConfirmContent.js';
import { useTopBarSlot } from './TopBarSlotContext.js';
import Loader from './Loader.js';
interface Props {
  currentProject: Project | null;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  onProjectNavigate: (id: string) => void;
  onProjectSave: (name: string) => Promise<unknown>;
  onProjectClear: () => void;
  isDemo?: boolean;
  isRecording: boolean;
  recDurationMs: number;
  canToggleDemoProject?: boolean;
  isPublishedDemo?: boolean;
  onToggleDemoProject?: () => Promise<void>;
  canGeneratePreviewClip?: boolean;
  onGeneratePreviewClip?: () => Promise<void>;
  canCreateLayerTemplate?: boolean;
  onCreateLayerTemplate?: () => Promise<void>;
  canSaveAsMyComposition?: boolean;
  isMyComposition?: boolean;
  onSaveAsMyComposition?: () => Promise<void>;
  isAudioUploading?: boolean;
}

function formatRecDuration(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

export default function ProjectTopBarActions({
  currentProject,
  projectName,
  onProjectNameChange,
  onProjectNavigate,
  onProjectSave,
  onProjectClear,
  isDemo,
  isRecording,
  recDurationMs,
  canToggleDemoProject,
  isPublishedDemo,
  onToggleDemoProject,
  canGeneratePreviewClip,
  onGeneratePreviewClip,
  canCreateLayerTemplate,
  onCreateLayerTemplate,
  canSaveAsMyComposition,
  isMyComposition,
  onSaveAsMyComposition,
  isAudioUploading,
}: Props) {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { openAuthModal } = useTopBarSlot();

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmProject, setDeleteConfirmProject] = useState<{ id: string; name: string } | null>(null);
  const [authSucceededAt, setAuthSucceededAt] = useState(0);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const saveAsRef = useRef<HTMLDivElement>(null);
  const saveAsEnterTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveAsLeaveTRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAuthActionRef = useRef<'save' | 'copy' | null>(null);
  // `saving`/`copying` state only disables the button after React commits the next render —
  // two click events landing before that commit (fast double-click, trackpad phantom taps) both
  // slip past the `disabled` check and fire the handler twice. This ref is checked/set
  // synchronously, closing that race regardless of render timing.
  const actionInFlightRef = useRef(false);
  const projectActionsDisabled = isRecording || saving || copying;

  useEffect(() => {
    if (!user) { setProjects([]); return; }
    setLoadingList(true);
    api.projects.list()
      .then(setProjects)
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }, [user]);

  useClickOutside(saveAsRef, saveAsOpen, () => { setSaveAsOpen(false); setProjectsOpen(false); });

  useEffect(() => {
    if (!isRecording) return;
    setProjectsOpen(false);
    setSaveAsOpen(false);
    setDeleteConfirmProject(null);
  }, [isRecording]);

  useEffect(() => () => {
    if (saveAsEnterTRef.current) clearTimeout(saveAsEnterTRef.current);
    if (saveAsLeaveTRef.current) clearTimeout(saveAsLeaveTRef.current);
  }, []);

  const onSaveAsAreaEnter = () => {
    if (saveAsLeaveTRef.current) { clearTimeout(saveAsLeaveTRef.current); saveAsLeaveTRef.current = null; }
    if (isRecording) return;
    saveAsEnterTRef.current = setTimeout(() => setSaveAsOpen(true), 48);
  };

  const onSaveAsAreaLeave = () => {
    if (saveAsEnterTRef.current) { clearTimeout(saveAsEnterTRef.current); saveAsEnterTRef.current = null; }
    saveAsLeaveTRef.current = setTimeout(() => {
      setSaveAsOpen(false);
      setProjectsOpen(false);
    }, 180);
  };

  const handleNameBlur = async () => {
    if (isRecording) return;
    const trimmed = projectName.trim() || t('untitledProject');
    onProjectNameChange(trimmed);
    if (!user) return;
    // No `currentProject` yet means this is a brand-new, never-persisted draft — the rename is
    // exactly the moment to bootstrap its first save, not just a no-op local rename.
    if (currentProject && trimmed === currentProject.name) return;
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
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isRecording) return;
    if (e.key === 'Enter') nameInputRef.current?.blur();
    if (e.key === 'Escape') onProjectNameChange(currentProject?.name ?? t('untitledProject'));
  };

  const doSave = async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setSaving(true);
    try {
      await onProjectSave(projectName.trim() || t('untitledProject'));
      const updated = await api.projects.list();
      setProjects(updated);
    } catch (err: any) {
      showToast(t(err?.message ?? 'saveError'), 'error');
    } finally {
      setSaving(false);
      actionInFlightRef.current = false;
    }
  };

  const handleSave = async () => {
    if (isRecording) return;
    if (!user) {
      pendingAuthActionRef.current = 'save';
      openAuthModal('login', () => setAuthSucceededAt(v => v + 1));
      return;
    }
    await doSave();
  };

  const handleToggleDemo = async () => {
    if (isRecording || !onToggleDemoProject || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setSaving(true);
    try {
      await onToggleDemoProject();
    } finally {
      setSaving(false);
      setSaveAsOpen(false);
      actionInFlightRef.current = false;
    }
  };

  const handleGeneratePreviewClip = async () => {
    if (isRecording || !onGeneratePreviewClip || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setSaving(true);
    try {
      await onGeneratePreviewClip();
    } finally {
      setSaving(false);
      setSaveAsOpen(false);
      actionInFlightRef.current = false;
    }
  };

  const handleCreateLayerTemplate = async () => {
    if (isRecording || !onCreateLayerTemplate || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setSaving(true);
    try {
      await onCreateLayerTemplate();
    } finally {
      setSaving(false);
      setSaveAsOpen(false);
      actionInFlightRef.current = false;
    }
  };

  const handleSaveAsMyComposition = async () => {
    if (isRecording || !onSaveAsMyComposition || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setSaving(true);
    try {
      await onSaveAsMyComposition();
    } finally {
      setSaving(false);
      setSaveAsOpen(false);
      actionInFlightRef.current = false;
    }
  };

  const doCopyCurrentProject = async () => {
    if (!currentProject?.id || isDemo || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setCopying(true);
    try {
      const copied = await api.projects.copy(currentProject.id);
      setProjects(prev => [copied, ...prev.filter(p => p.id !== copied.id)]);
      onProjectNavigate(copied.id);
      setProjectsOpen(false);
      setSaveAsOpen(false);
    } catch {
      showToast(t('projectCopyFailed'), 'error');
    } finally {
      setCopying(false);
      actionInFlightRef.current = false;
    }
  };

  const handleCopyCurrentProject = async () => {
    if (isRecording) return;
    if (!user) {
      pendingAuthActionRef.current = 'copy';
      openAuthModal('login', () => setAuthSucceededAt(v => v + 1));
      return;
    }
    await doCopyCurrentProject();
  };

  useEffect(() => {
    if (authSucceededAt === 0 || !user) return;
    const action = pendingAuthActionRef.current;
    pendingAuthActionRef.current = null;
    if (action === 'save') void doSave();
    else if (action === 'copy') void doCopyCurrentProject();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authSucceededAt, user]);

  const handleLoad = (id: string) => {
    if (isRecording) return;
    onProjectNavigate(id);
    setProjectsOpen(false);
    setSaveAsOpen(false);
  };

  const handleDeleteRequest = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    if (isRecording) return;
    setDeleteConfirmProject({ id, name });
  };

  const handleDeleteConfirm = async () => {
    if (isRecording || !deleteConfirmProject) return;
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
      <div className="topbar-project-name-wrap">
        {isRecording && (
          <div className="badge rec-badge">
            <span className="rec-indicator" />
            <span>REC</span>
            {recDurationMs > 0 && <span>{formatRecDuration(recDurationMs)}</span>}
          </div>
        )}
        {isAudioUploading && (
          <div className="badge audio-upload-badge">
            <Loader compact label={t('audioUploadSavingShort')} />
          </div>
        )}
        <div
          className="topbar-projects-wrap"
          ref={saveAsRef}
          onMouseEnter={onSaveAsAreaEnter}
          onMouseLeave={onSaveAsAreaLeave}
        >
          <button
            className="btn-icon"
            disabled={projectActionsDisabled}
            onClick={() => setSaveAsOpen(o => !o)}
          >
            <ChevronDown size={15} />
          </button>
          {saveAsOpen && (projectsOpen ? (
            <div className="topbar-dropdown scroll-pane">
              {loadingList && (
                <div className="topbar-dropdown-empty">
                  <Loader compact label={t('loading')} />
                </div>
              )}
              {!loadingList && projects.length === 0 && (
                <div className="topbar-dropdown-empty">{t('noProjects')}</div>
              )}
              {projects.map(p => (
                <div
                  key={p.id}
                  className={`topbar-dropdown-item${currentProject?.id === p.id ? ' active' : ''}`}
                >
                  <button
                    className="topbar-dropdown-item-load"
                    disabled={isRecording}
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
                    disabled={isRecording || deletingId === p.id}
                    onClick={(e) => handleDeleteRequest(e, p.id, p.name)}
                    title={t('removeLayer')}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="topbar-dropdown">
              <div className="topbar-dropdown-item">
                <button
                  className="topbar-dropdown-item-load"
                  disabled={isRecording}
                  onClick={() => {
                    if (isRecording) return;
                    onProjectClear();
                    setSaveAsOpen(false);
                  }}
                >
                  <FilePlus size={15} />
                  <span className="topbar-dropdown-item-name">{t('newProject')}</span>
                </button>
              </div>
              <div className="topbar-dropdown-item">
                <button
                  className="topbar-dropdown-item-load"
                  disabled={isRecording}
                  onClick={() => setProjectsOpen(true)}
                >
                  <FolderOpenDot size={15} />
                  <span className="topbar-dropdown-item-name">{t('openProject')}</span>
                </button>
              </div>
              <div className="topbar-dropdown-item">
                <button
                  className="topbar-dropdown-item-load"
                  disabled={isRecording || !currentProject?.id || Boolean(isDemo) || copying}
                  onClick={handleCopyCurrentProject}
                >
                  <Copy size={15} />
                  <span className="topbar-dropdown-item-name">
                    {!user ? t('loginToSave') : t('copyProjectTitle')}
                  </span>
                </button>
              </div>
              {canToggleDemoProject && (
                <div className="topbar-dropdown-item">
                  <button
                    className="topbar-dropdown-item-load"
                    disabled={projectActionsDisabled}
                    onClick={handleToggleDemo}
                  >
                    <span>{isPublishedDemo ? 'D-' : 'D+'}</span>
                    <span className="topbar-dropdown-item-name">
                      {isPublishedDemo ? t('demoUnpublishFromCatalog') : t('demoPublishToCatalog')}
                    </span>
                  </button>
                </div>
              )}
              {canGeneratePreviewClip && isPublishedDemo && (
                <div className="topbar-dropdown-item">
                  <button
                    className="topbar-dropdown-item-load"
                    disabled={projectActionsDisabled}
                    onClick={handleGeneratePreviewClip}
                  >
                    <Film size={15} />
                    <span className="topbar-dropdown-item-name">{t('demoGeneratePreviewClip')}</span>
                  </button>
                </div>
              )}
              {canCreateLayerTemplate && (
                <div className="topbar-dropdown-item">
                  <button
                    className="topbar-dropdown-item-load"
                    disabled={projectActionsDisabled}
                    onClick={handleCreateLayerTemplate}
                  >
                    <Layers size={15} />
                    <span className="topbar-dropdown-item-name">{t('saveAsLayerTemplate')}</span>
                  </button>
                </div>
              )}
              {canSaveAsMyComposition && (
                <div className="topbar-dropdown-item">
                  <button
                    className="topbar-dropdown-item-load"
                    disabled={projectActionsDisabled}
                    onClick={handleSaveAsMyComposition}
                  >
                    <Layers size={15} />
                    <span className="topbar-dropdown-item-name">
                      {t(isMyComposition ? 'myCompositionUnmark' : 'saveAsMyComposition')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          className="btn-icon"
          disabled={projectActionsDisabled}
          title={!user ? t('loginToSave') : isDemo ? t('demoSaveCopy') : t('saveProject')}
          onClick={handleSave}
        >
          <Save size={15} />
        </button>
      </div>
      <div className="topbar-project-name-wrap">
        {isMyComposition && (
          <div className="badge composition-badge" title={t('layerCompositionBadge')}>
            <Layers size={11} />
            <span>{t('layerCompositionBadge')}</span>
          </div>
        )}
        <input
          ref={nameInputRef}
          className="topbar-project-name-input"
          value={projectName}
          placeholder={t('untitledProject')}
          disabled={isRecording}
          onChange={e => onProjectNameChange(e.target.value)}
          onBlur={handleNameBlur}
          onKeyDown={handleNameKeyDown}
          maxLength={255}
        />
      </div>

      {deleteConfirmProject && (
        <Modal title={t('deleteProjectTitle')} onClose={() => setDeleteConfirmProject(null)}>
          <DangerConfirmContent
            warning={t('deleteProjectWarning')}
            context={deleteConfirmProject.name || t('untitledProject')}
            confirmLabel={t('deleteProjectConfirm')}
            cancelLabel={t('cancel')}
            confirmDisabled={isRecording || deletingId === deleteConfirmProject.id}
            loading={deletingId === deleteConfirmProject.id}
            onCancel={() => setDeleteConfirmProject(null)}
            onConfirm={handleDeleteConfirm}
          />
        </Modal>
      )}
    </>
  );
}

