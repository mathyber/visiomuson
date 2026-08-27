import { useEffect, useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import { api, type AiModelCatalogRow } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import Modal from '../../components/Modal.js';
import DangerConfirmContent from '../../components/DangerConfirmContent.js';

interface Props {
  /** Current default row id (aiEffectsSettings.effectModelId) — used to highlight/gate the "set
   * default" action per row. Owned by the parent tab since it lives on the settings summary, not
   * this component's own model list. */
  defaultModelId: string | null;
  /** Fired after a successful "set default" click, so the parent can update its own settings
   * summary without a full re-fetch. */
  onDefaultChanged: (id: string) => void;
}

/**
 * Full CRUD for the admin-managed AI model catalog (backend db/schema.ts's aiModelCatalog) — the
 * admin freely types in any provider+model, sets its own credit price, and toggles
 * `enabledForUsers` to control what end users can pick at generation time
 * (AiEffectPromptSection.tsx / AiProcessorPromptSection.tsx). The enabled/disabled split here is
 * purely a UI convenience for the admin — the actual security enforcement happens server-side in
 * aiEffects/routes.ts's resolveEffectModelForRequest(), which only ever accepts enabled rows
 * regardless of what a request asks for.
 */
export default function AiModelCatalogSection({ defaultModelId, onDefaultChanged }: Props) {
  const { t } = useT();
  const [rows, setRows] = useState<AiModelCatalogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiModelCatalogRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [newProvider, setNewProvider] = useState<'openai' | 'anthropic' | 'deepseek' | 'grok'>('openai');
  const [newModel, setNewModel] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCreditCost, setNewCreditCost] = useState('1');
  const [newEnabled, setNewEnabled] = useState(false);
  const [newSupportsImage, setNewSupportsImage] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await api.aiEffects.modelsAdminList());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiModelsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAdd = async () => {
    const trimmedModel = newModel.trim();
    if (!trimmedModel) return;
    const creditCost = Number(newCreditCost);
    setAdding(true);
    setError('');
    try {
      const created = await api.aiEffects.modelsAdminCreate({
        provider: newProvider,
        model: trimmedModel,
        label: newLabel.trim() || trimmedModel,
        creditCost: Number.isInteger(creditCost) && creditCost > 0 ? creditCost : 1,
        enabledForUsers: newEnabled,
        supportsImage: newSupportsImage,
      });
      setRows((prev) => [...prev, created]);
      setNewModel('');
      setNewLabel('');
      setNewCreditCost('1');
      setNewEnabled(false);
      setNewSupportsImage(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiModelsSaveFailed'));
    } finally {
      setAdding(false);
    }
  };

  const patchRow = async (id: string, patch: { label?: string; creditCost?: number; enabledForUsers?: boolean; supportsImage?: boolean }) => {
    setBusyId(id);
    setError('');
    try {
      const updated = await api.aiEffects.modelsAdminUpdate(id, patch);
      setRows((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiModelsSaveFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (row: AiModelCatalogRow) => {
    setBusyId(row.id);
    setError('');
    try {
      await api.admin.updateAiEffectsSettings({ effectModelId: row.id });
      onDefaultChanged(row.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiModelsSaveFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.aiEffects.modelsAdminDelete(deleteTarget.id);
      setRows((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      if (deleteTarget.id === defaultModelId) onDefaultChanged('');
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminAiModelsDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="profile-section admin-policy-section">
      <div className="profile-section-header">
        <span>{t('adminAiModelsHeader')}</span>
      </div>

      <div className="admin-policy-body">
        {error && <div className="auth-error">{error}</div>}
        {loading && <div>{t('adminAiModelsLoading')}</div>}

        {!loading && (
        <div className="admin-ai-model-list">
        {rows.map((row) => (
          <div key={row.id} className="admin-ai-model-row">
            <span className="admin-ai-model-provider">{row.provider}</span>
            <span className="admin-ai-model-name" title={row.model}>{row.model}</span>
            <input
              className="auth-input admin-ai-model-label-input"
              value={row.label}
              disabled={busyId === row.id}
              onChange={(e) => setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r)))}
              onBlur={(e) => { if (e.target.value.trim()) void patchRow(row.id, { label: e.target.value.trim() }); }}
            />
            <input
              type="number"
              min={1}
              step={1}
              className="auth-input admin-ai-model-cost-input"
              value={row.creditCost}
              disabled={busyId === row.id}
              onChange={(e) => setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, creditCost: Number(e.target.value) } : r)))}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n > 0) void patchRow(row.id, { creditCost: n });
              }}
            />
            <label className="admin-ai-model-enabled-label">
              <input
                type="checkbox"
                checked={row.enabledForUsers}
                disabled={busyId === row.id}
                onChange={(e) => void patchRow(row.id, { enabledForUsers: e.target.checked })}
              />
              {t('adminAiModelsEnabledForUsers')}
            </label>
            <label className="admin-ai-model-enabled-label">
              <input
                type="checkbox"
                checked={row.supportsImage}
                disabled={busyId === row.id}
                onChange={(e) => void patchRow(row.id, { supportsImage: e.target.checked })}
              />
              {t('adminAiModelsSupportsImage')}
            </label>
            <button
              type="button"
              className="btn-icon btn-icon-sm"
              disabled={busyId === row.id || row.id === defaultModelId}
              title={row.id === defaultModelId ? t('adminAiModelsDefault') : t('adminAiModelsSetDefault')}
              onClick={() => void handleSetDefault(row)}
            >
              <Star size={12} fill={row.id === defaultModelId ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="btn-icon btn-icon-sm"
              disabled={busyId === row.id}
              title={t('adminAiModelsDelete')}
              onClick={() => setDeleteTarget(row)}
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}

        <div className="admin-ai-model-row admin-ai-model-add-row">
          <select
            className="auth-input"
            value={newProvider}
            onChange={(e) => setNewProvider(e.target.value as 'openai' | 'anthropic' | 'deepseek' | 'grok')}
          >
            <option value="openai">openai</option>
            <option value="anthropic">anthropic</option>
            <option value="deepseek">deepseek</option>
            <option value="grok">grok</option>
          </select>
          <input
            className="auth-input"
            placeholder={t('adminAiModelsModelPlaceholder')}
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
          />
          <input
            className="auth-input admin-ai-model-label-input"
            placeholder={t('adminAiModelsLabelPlaceholder')}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
          />
          <input
            type="number"
            min={1}
            step={1}
            className="auth-input admin-ai-model-cost-input"
            value={newCreditCost}
            onChange={(e) => setNewCreditCost(e.target.value)}
          />
          <label className="admin-ai-model-enabled-label">
            <input type="checkbox" checked={newEnabled} onChange={(e) => setNewEnabled(e.target.checked)} />
            {t('adminAiModelsEnabledForUsers')}
          </label>
          <label className="admin-ai-model-enabled-label">
            <input type="checkbox" checked={newSupportsImage} onChange={(e) => setNewSupportsImage(e.target.checked)} />
            {t('adminAiModelsSupportsImage')}
          </label>
          <button className="btn" disabled={adding || !newModel.trim()} onClick={() => void handleAdd()}>
            {t('adminAiModelsAdd')}
          </button>
        </div>
        </div>
        )}
      </div>

      {deleteTarget && (
        <Modal title={t('adminAiModelsDeleteConfirmTitle')} onClose={() => setDeleteTarget(null)}>
          <DangerConfirmContent
            warning={t('adminAiModelsDeleteConfirmWarning')}
            context={deleteTarget.label}
            confirmLabel={t('adminAiModelsDelete')}
            cancelLabel={t('adminAiModelsCancel')}
            confirmDisabled={deleting}
            onConfirm={() => void handleDeleteConfirm()}
            onCancel={() => setDeleteTarget(null)}
          />
        </Modal>
      )}
    </section>
  );
}
