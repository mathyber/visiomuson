import { lazy, Suspense, useEffect, useState } from 'react';
import { Clock, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { api, type GlobalAiEffect } from '../../api/client.js';
import { EFFECT_CATEGORY_LABELS, EFFECT_CATEGORY_ORDER, type EffectCategory } from '@shared/effects/registry.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

function EditModal({
  effect,
  onSave,
  onClose,
}: {
  effect: GlobalAiEffect;
  onSave: (params: { name: string; category: EffectCategory; icon: string }) => Promise<void>;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const [name, setName] = useState(effect.name);
  const [category, setCategory] = useState<EffectCategory>(effect.category);
  const [icon, setIcon] = useState(effect.icon);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedIcon = icon.trim();
    if (!trimmedName || !trimmedIcon) return;
    setSaving(true);
    setError('');
    try {
      await onSave({ name: trimmedName, category, icon: trimmedIcon });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiEffectEditFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t('adminGlobalAiEffectEditTitle')} onClose={onClose}>
      <div className="modal-body">
        <label className="settings-field-label">{t('aiEffectSaveNameLabel')}</label>
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <label className="settings-field-label">{t('aiEffectSaveCategoryLabel')}</label>
        <select
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={category}
          onChange={(e) => setCategory(e.target.value as EffectCategory)}
        >
          {EFFECT_CATEGORY_ORDER.map((cat) => (
            <option key={cat} value={cat}>{EFFECT_CATEGORY_LABELS[cat][lang]}</option>
          ))}
        </select>
        <label className="settings-field-label">{t('aiEffectSaveIconLabel')}</label>
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={icon}
          maxLength={8}
          onChange={(e) => setIcon(e.target.value)}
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
            disabled={saving || !name.trim() || !icon.trim()}
          >
            {t('save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Admin management for globally-published AI effects (see CLAUDE.md) — moved here from the
 * visual picker modal, which now only lets you pick/favorite an effect, not manage it. */
export default function AdminGlobalAiEffectsTab() {
  const { t, lang } = useT();
  const [effects, setEffects] = useState<GlobalAiEffect[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GlobalAiEffect | null>(null);
  const [editTarget, setEditTarget] = useState<GlobalAiEffect | null>(null);
  const [error, setError] = useState('');

  const loadEffects = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.aiEffects.globalList();
      setEffects(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiEffectsRefreshFailed'));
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
      await api.aiEffects.globalDelete(deleteTarget.id);
      setEffects((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminGlobalAiEffectDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const handleEditConfirm = async (params: { name: string; category: EffectCategory; icon: string }) => {
    if (!editTarget) return;
    const updated = await api.aiEffects.globalRename(editTarget.id, params);
    setEffects((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setEditTarget(null);
  };

  return (
    <TabContentBlock
      label="adminGlobalAiEffectsTitle"
      loading={loading}
      noData={effects.length === 0 && t('adminGlobalAiEffectsEmpty')}
      onClickButton={() => void loadEffects()}
      buttonLabel="adminGlobalAiEffectsRefresh"
      description={`${t('adminGlobalAiEffectsTotal')}: ${effects.length}`}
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
                <Sparkles size={24} />
              </div>
            )}
            <div className="project-card-body">
              <div className="project-card-name" title={effect.name}>{effect.icon} {effect.name}</div>
              <div className="project-card-meta">
                <span>{EFFECT_CATEGORY_LABELS[effect.category]?.[lang]}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(effect.createdAt)}</span>
              </div>
              <div className="project-card-actions">
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('adminGlobalAiEffectEditTitle')}
                  onClick={() => setEditTarget(effect)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('adminGlobalAiEffectDeleteTitle')}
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
          <Modal title={t('adminGlobalAiEffectDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('adminGlobalAiEffectDeleteWarning')}
              context={deleteTarget.name}
              confirmLabel={t('adminGlobalAiEffectDeleteConfirm')}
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
            effect={editTarget}
            onSave={handleEditConfirm}
            onClose={() => setEditTarget(null)}
          />
        </Suspense>
      )}
    </TabContentBlock>
  );
}
