import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, type SiteNotice, type SiteNoticeSeverity } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

const SEVERITIES: SiteNoticeSeverity[] = ['info', 'warning', 'critical'];

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

interface NoticeFormState {
  title: string;
  message: string;
  titleRu: string;
  messageRu: string;
  severity: SiteNoticeSeverity;
  active: boolean;
}

function EditorModal({
  notice,
  onSave,
  onClose,
}: {
  notice: SiteNotice | null;
  onSave: (state: NoticeFormState) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const [state, setState] = useState<NoticeFormState>({
    title: notice?.title ?? '',
    message: notice?.message ?? '',
    titleRu: notice?.titleRu ?? '',
    messageRu: notice?.messageRu ?? '',
    severity: notice?.severity ?? 'info',
    active: notice?.active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (!state.message.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onSave(state);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAnnouncementsSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t(notice ? 'adminAnnouncementsEditTitle' : 'adminAnnouncementsCreateTitle')} onClose={onClose}>
      <div className="modal-body">
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          placeholder={t('adminAnnouncementsTitleField')}
          value={state.title}
          autoFocus
          onChange={(e) => setState((s) => ({ ...s, title: e.target.value }))}
        />
        <textarea
          className="topbar-project-name-input"
          style={{ width: '100%', minHeight: 90, marginBottom: 8, resize: 'vertical' }}
          placeholder={t('adminAnnouncementsMessageField')}
          value={state.message}
          onChange={(e) => setState((s) => ({ ...s, message: e.target.value }))}
        />
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          placeholder={t('adminAnnouncementsTitleFieldRu')}
          value={state.titleRu}
          onChange={(e) => setState((s) => ({ ...s, titleRu: e.target.value }))}
        />
        <textarea
          className="topbar-project-name-input"
          style={{ width: '100%', minHeight: 90, marginBottom: 8, resize: 'vertical' }}
          placeholder={t('adminAnnouncementsMessageFieldRu')}
          value={state.messageRu}
          onChange={(e) => setState((s) => ({ ...s, messageRu: e.target.value }))}
        />
        <div className="sb-row" style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
          <select
            className="sb-inline-select"
            value={state.severity}
            onChange={(e) => setState((s) => ({ ...s, severity: e.target.value as SiteNoticeSeverity }))}
          >
            {SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>{t(`adminAnnouncementsSeverity_${sev}` as const)}</option>
            ))}
          </select>
          <label className="sb-row" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={state.active}
              onChange={(e) => setState((s) => ({ ...s, active: e.target.checked }))}
            />
            {t('adminAnnouncementsActiveField')}
          </label>
        </div>
        {error && <div className="auth-error" style={{ marginBottom: 8 }}>{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
            {t('cancel')}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSave()}
            disabled={saving || !state.message.trim()}
          >
            {t('save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function AdminAnnouncementsTab() {
  const { t } = useT();
  const [items, setItems] = useState<SiteNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editorTarget, setEditorTarget] = useState<SiteNotice | 'new' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SiteNotice | null>(null);
  const [deleting, setDeleting] = useState(false);
  const loadedRef = useRef(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.announcements.adminList();
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAnnouncementsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void load();
  }, []);

  const handleSave = async (state: NoticeFormState) => {
    if (editorTarget && editorTarget !== 'new') {
      const updated = await api.announcements.update(editorTarget.id, state);
      setItems((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } else {
      const created = await api.announcements.create(state);
      setItems((prev) => [created, ...prev]);
    }
  };

  const handleToggleActive = async (notice: SiteNotice) => {
    const updated = await api.announcements.update(notice.id, { active: !notice.active });
    setItems((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.announcements.delete(deleteTarget.id);
      setItems((prev) => prev.filter((n) => n.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAnnouncementsDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
    <TabContentBlock
      label="adminAnnouncementsTitle"
      loading={loading}
      noData={items.length === 0 && t('adminAnnouncementsNoItems')}
      error={error}
      description={
        <button className="btn" onClick={() => setEditorTarget('new')}>
          <Plus size={14} />
          {t('adminAnnouncementsCreateTitle')}
        </button>
      }
    >
      <div className="dashboard-grid">
        {items.map((notice) => (
          <article key={notice.id} className="project-card admin-template-card">
            <div className="project-card-body">
              <div className="project-card-name" title={notice.title || notice.message}>
                {notice.title || notice.message}
              </div>
              <div className="project-card-meta">
                <span>{t(`adminAnnouncementsSeverity_${notice.severity}` as const)}</span>
                <span>·</span>
                <span>{notice.active ? t('adminAnnouncementsActiveField') : t('adminAnnouncementsInactive')}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <span>{formatDateTime(notice.updatedAt)}</span>
              </div>
              <div className="project-card-actions">
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={notice.active ? t('adminAnnouncementsDeactivate') : t('adminAnnouncementsActivate')}
                  onClick={() => void handleToggleActive(notice)}
                >
                  {notice.active ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('adminAnnouncementsEditTitle')}
                  onClick={() => setEditorTarget(notice)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('adminAnnouncementsDeleteTitle')}
                  onClick={() => setDeleteTarget(notice)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </TabContentBlock>

    {editorTarget && (
      <Suspense fallback={null}>
        <EditorModal
          notice={editorTarget === 'new' ? null : editorTarget}
          onSave={handleSave}
          onClose={() => setEditorTarget(null)}
        />
      </Suspense>
    )}

    {deleteTarget && (
      <Suspense fallback={null}>
        <Modal title={t('adminAnnouncementsDeleteTitle')} onClose={() => setDeleteTarget(null)}>
          <DangerConfirmContent
            warning={t('adminAnnouncementsDeleteWarning')}
            context={deleteTarget.title || deleteTarget.message}
            confirmLabel={t('adminAnnouncementsDeleteConfirm')}
            cancelLabel={t('cancel')}
            confirmDisabled={deleting}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => void handleDeleteConfirm()}
          />
        </Modal>
      </Suspense>
    )}
    </>
  );
}
