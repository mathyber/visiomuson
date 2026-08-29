import { lazy, Suspense, useEffect, useState } from 'react';
import { BrainCircuit, Clock, Copy, Pencil, Trash2 } from 'lucide-react';
import { api, type SavedAiEffect } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));
const RenameModal = lazy(() => import('../../components/RenameModal.js'));

/** Personal library management for a user's saved AI effects (see CLAUDE.md) — moved here from
 * the visual picker modal, which now only lets you pick/favorite an effect, not manage it. */
export default function MyAiEffectsTab() {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';
  const [effects, setEffects] = useState<SavedAiEffect[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedAiEffect | null>(null);
  const [renameTarget, setRenameTarget] = useState<SavedAiEffect | null>(null);
  const [error, setError] = useState('');

  const loadEffects = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.aiEffects.savedList();
      setEffects(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myAiEffectsRefreshFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEffects();
  }, []);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.aiEffects.savedDelete(deleteTarget.id);
      setEffects((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myAiEffectDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const handleRenameConfirm = async (name: string) => {
    if (!renameTarget) return;
    const updated = await api.aiEffects.savedRename(renameTarget.id, name);
    setEffects((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setRenameTarget(null);
  };

  const handleCopyInfo = async (effect: SavedAiEffect) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(effect, null, 2));
      showToast(t('myAiEffectCopied'), 'success');
    } catch {
      showToast(t('myAiEffectCopyFailed'), 'error');
    }
  };

  return (
    <TabContentBlock
      label="myAiEffectsTitle"
      loading={loading}
      noData={effects.length === 0 && t('myAiEffectsEmpty')}
      onClickButton={() => void loadEffects()}
      buttonLabel="myAiEffectsRefresh"
      description={`${t('myAiEffectsTotal')}: ${effects.length}`}
      error={error}
    >
      <div className="dashboard-grid">
        {effects.map((effect) => (
          <article key={effect.id} className="project-card admin-template-card">
            {effect.thumbnailUrl ? (
              <img
                className="project-card-thumb"
                src={effect.thumbnailUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="project-card-thumb admin-template-thumb-empty">
                <BrainCircuit size={24} />
              </div>
            )}
            <div className="project-card-body">
              <div className="project-card-name" title={effect.name}>{effect.name}</div>
              <div className="project-card-meta" title={effect.prompt}>
                <span>{effect.prompt}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(effect.createdAt)}</span>
              </div>
              <div className="project-card-actions">
                {isAdmin && (
                  <button
                    className="project-card-delete project-card-copy btn-icon"
                    title={t('myAiEffectCopyTitle')}
                    onClick={() => void handleCopyInfo(effect)}
                  >
                    <Copy size={14} />
                  </button>
                )}
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('myAiEffectRenameTitle')}
                  onClick={() => setRenameTarget(effect)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('myAiEffectDeleteTitle')}
                  onClick={() => setDeleteTarget(effect)}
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
          <Modal title={t('myAiEffectDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('myAiEffectDeleteWarning')}
              context={deleteTarget.name}
              confirmLabel={t('myAiEffectDeleteConfirm')}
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
            title={t('myAiEffectRenameTitle')}
            initialName={renameTarget.name}
            errorFallback={t('myAiEffectRenameFailed')}
            onSave={handleRenameConfirm}
            onClose={() => setRenameTarget(null)}
          />
        </Suspense>
      )}
    </TabContentBlock>
  );
}
