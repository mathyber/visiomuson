import { lazy, Suspense, useEffect, useState } from 'react';
import { Clock, Copy, Pencil, Trash2, Wand2 } from 'lucide-react';
import { api, type SavedAiProcessor } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

function RenameModal({
  processor,
  onSave,
  onClose,
}: {
  processor: SavedAiProcessor;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const [name, setName] = useState(processor.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError('');
    try {
      await onSave(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myAiProcessorRenameFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t('myAiProcessorRenameTitle')} onClose={onClose}>
      <div className="modal-body">
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void handleSave(); }}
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

/** Personal library management for a user's saved AI processors ('aiCustom' chain step) — the
 * processor-step counterpart of MyAiEffectsTab.tsx. */
export default function MyAiProcessorsTab() {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';
  const [processors, setProcessors] = useState<SavedAiProcessor[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedAiProcessor | null>(null);
  const [renameTarget, setRenameTarget] = useState<SavedAiProcessor | null>(null);
  const [error, setError] = useState('');

  const loadProcessors = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.aiProcessors.savedList();
      setProcessors(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myAiProcessorsRefreshFailed'));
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
      await api.aiProcessors.savedDelete(deleteTarget.id);
      setProcessors((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myAiProcessorDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const handleRenameConfirm = async (name: string) => {
    if (!renameTarget) return;
    const updated = await api.aiProcessors.savedRename(renameTarget.id, name);
    setProcessors((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setRenameTarget(null);
  };

  const handleCopyInfo = async (processor: SavedAiProcessor) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(processor, null, 2));
      showToast(t('myAiProcessorCopied'), 'success');
    } catch {
      showToast(t('myAiProcessorCopyFailed'), 'error');
    }
  };

  return (
    <TabContentBlock
      label="myAiProcessorsTitle"
      loading={loading}
      noData={processors.length === 0 && t('myAiProcessorsEmpty')}
      onClickButton={() => void loadProcessors()}
      buttonLabel="myAiProcessorsRefresh"
      description={`${t('myAiProcessorsTotal')}: ${processors.length}`}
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
              <div className="project-card-meta" title={processor.prompt}>
                <span>{processor.prompt}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(processor.createdAt)}</span>
              </div>
              <div className="project-card-actions">
                {isAdmin && (
                  <button
                    className="project-card-delete project-card-copy btn-icon"
                    title={t('myAiProcessorCopyTitle')}
                    onClick={() => void handleCopyInfo(processor)}
                  >
                    <Copy size={14} />
                  </button>
                )}
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('myAiProcessorRenameTitle')}
                  onClick={() => setRenameTarget(processor)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('myAiProcessorDeleteTitle')}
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
          <Modal title={t('myAiProcessorDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('myAiProcessorDeleteWarning')}
              context={deleteTarget.name}
              confirmLabel={t('myAiProcessorDeleteConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}

      {renameTarget && (
        <Suspense fallback={null}>
          <RenameModal
            processor={renameTarget}
            onSave={handleRenameConfirm}
            onClose={() => setRenameTarget(null)}
          />
        </Suspense>
      )}
    </TabContentBlock>
  );
}
