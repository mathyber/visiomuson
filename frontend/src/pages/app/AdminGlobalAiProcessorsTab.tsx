import { lazy, Suspense, useEffect, useState } from 'react';
import { Clock, Pencil, Trash2, Wand2 } from 'lucide-react';
import { api, type GlobalAiProcessor } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

function EditModal({
  processor,
  onSave,
  onClose,
}: {
  processor: GlobalAiProcessor;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const [name, setName] = useState(processor.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setSaving(true);
    setError('');
    try {
      await onSave(trimmedName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiProcessorEditFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t('adminGlobalAiProcessorEditTitle')} onClose={onClose}>
      <div className="modal-body">
        <label className="settings-field-label">{t('aiProcessorSaveNameLabel')}</label>
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        {error && <div className="auth-error" style={{ marginBottom: 8 }}>{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
            {t('cancel')}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSave()}
            disabled={saving || !name.trim()}
          >
            {t('save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Admin management for globally-published AI processors ('aiCustom' chain step) — the
 * processor-step counterpart of AdminGlobalAiEffectsTab.tsx. No category/icon fields: the
 * processor library picker has no category tabs. */
export default function AdminGlobalAiProcessorsTab() {
  const { t } = useT();
  const [processors, setProcessors] = useState<GlobalAiProcessor[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GlobalAiProcessor | null>(null);
  const [editTarget, setEditTarget] = useState<GlobalAiProcessor | null>(null);
  const [error, setError] = useState('');

  const loadProcessors = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.aiProcessors.globalList();
      setProcessors(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiProcessorsRefreshFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProcessors();
  }, []);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.aiProcessors.globalDelete(deleteTarget.id);
      setProcessors((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiProcessorDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const handleEditConfirm = async (name: string) => {
    if (!editTarget) return;
    const updated = await api.aiProcessors.globalRename(editTarget.id, name);
    setProcessors((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setEditTarget(null);
  };

  return (
    <TabContentBlock
      label="adminGlobalAiProcessorsTitle"
      loading={loading}
      noData={processors.length === 0 && t('adminGlobalAiProcessorsEmpty')}
      onClickButton={() => void loadProcessors()}
      buttonLabel="adminGlobalAiProcessorsRefresh"
      description={`${t('adminGlobalAiProcessorsTotal')}: ${processors.length}`}
      error={error}
    >
      <div className="dashboard-grid">
        {processors.map((processor) => (
          <article key={processor.id} className="project-card admin-template-card">
            {processor.thumbnailUrl ? (
              <img
                className="project-card-thumb"
                src={processor.thumbnailUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="project-card-thumb admin-template-thumb-empty">
                <Wand2 size={24} />
              </div>
            )}
            <div className="project-card-body">
              <div className="project-card-name" title={processor.name}>{processor.name}</div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(processor.createdAt)}</span>
              </div>
              <div className="project-card-actions">
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('adminGlobalAiProcessorEditTitle')}
                  onClick={() => setEditTarget(processor)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('adminGlobalAiProcessorDeleteTitle')}
                  onClick={() => setDeleteTarget(processor)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {deleteTarget && (
        <Suspense fallback={null}>
          <Modal title={t('adminGlobalAiProcessorDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('adminGlobalAiProcessorDeleteWarning')}
              context={deleteTarget.name}
              confirmLabel={t('adminGlobalAiProcessorDeleteConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}

      {editTarget && (
        <Suspense fallback={null}>
          <EditModal
            processor={editTarget}
            onSave={handleEditConfirm}
            onClose={() => setEditTarget(null)}
          />
        </Suspense>
      )}
    </TabContentBlock>
  );
}
