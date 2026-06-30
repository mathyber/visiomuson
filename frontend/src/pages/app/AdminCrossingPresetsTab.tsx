import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Clock, Pencil, RadioTower, Trash2 } from 'lucide-react';
import { api, type CrossingPreset } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

function RenameModal({
  preset,
  onSave,
  onClose,
}: {
  preset: CrossingPreset;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const [name, setName] = useState(preset.name);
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
      setError(err instanceof Error ? err.message : t('crossingPresetsRenameFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={t('crossingPresetsRenameTitle')} onClose={onClose}>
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

function PresetConfigBadge({ preset }: { preset: CrossingPreset }) {
  const cfg = preset.config;
  return (
    <div className="project-card-meta">
      <RadioTower size={12} />
      <span>
        {(cfg.freqMin ?? 0).toFixed(2)}–{(cfg.freqMax ?? 1).toFixed(2)} · thr {(cfg.threshold ?? 0).toFixed(2)}
      </span>
    </div>
  );
}

export default function AdminCrossingPresetsTab() {
  const { t } = useT();
  const [presets, setPresets] = useState<CrossingPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CrossingPreset | null>(null);
  const [renameTarget, setRenameTarget] = useState<CrossingPreset | null>(null);
  const [error, setError] = useState('');
  const loadedRef = useRef(false);

  const loadPresets = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.crossingPresets.list();
      setPresets(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminCrossingPresetsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void loadPresets();
  }, []);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.crossingPresets.delete(deleteTarget.id);
      setPresets(prev => prev.filter(p => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('crossingPresetsDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const handleRenameConfirm = async (name: string) => {
    if (!renameTarget) return;
    const updated = await api.crossingPresets.rename(renameTarget.id, name);
    setPresets(prev => prev.map(p => p.id === updated.id ? updated : p));
    setRenameTarget(null);
  };

  return (
    <TabContentBlock
      label="adminCrossingPresetsTitle"
      loading={loading}
      noData={presets.length === 0 && t('adminCrossingPresetsNoItems')}
      onClickButton={() => void loadPresets()}
      buttonLabel="adminCrossingPresetsRefresh"
      description={`${t('adminCrossingPresetsTotal')}: ${presets.length}`}
      error={error}
    >
      <div className="dashboard-grid">
        {presets.map(preset => (
          <article key={preset.id} className="project-card admin-template-card">
<div className="project-card-body">
              <div className="project-card-name" title={preset.name}>{preset.name}</div>
              <PresetConfigBadge preset={preset} />
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(preset.updatedAt)}</span>
              </div>
              <div className="project-card-actions">
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('crossingPresetsRenameTitle')}
                  onClick={() => setRenameTarget(preset)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('crossingPresetsDeleteTitle')}
                  onClick={() => setDeleteTarget(preset)}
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
          <Modal title={t('crossingPresetsDeleteTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('crossingPresetsDeleteWarning')}
              context={deleteTarget.name}
              confirmLabel={t('crossingPresetsDeleteConfirm')}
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
            preset={renameTarget}
            onSave={handleRenameConfirm}
            onClose={() => setRenameTarget(null)}
          />
        </Suspense>
      )}
    </TabContentBlock>
  );
}
