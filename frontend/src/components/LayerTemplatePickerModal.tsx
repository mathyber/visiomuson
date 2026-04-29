import { useEffect, useState } from 'react';
import { Layers, Trash2, X } from 'lucide-react';
import { api, type LayerTemplateSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from './Toast.js';
import Loader from './Loader.js';
import Modal from './Modal.js';
import DangerConfirmContent from './DangerConfirmContent.js';

interface Props {
  onSelect: (template: LayerTemplateSummary) => Promise<void> | void;
  onClose: () => void;
}

export default function LayerTemplatePickerModal({ onSelect, onClose }: Props) {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<LayerTemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LayerTemplateSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const canDelete = user?.role === 'admin';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    api.layerTemplates.list()
      .then(items => {
        if (!cancelled) setTemplates(items);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSelect = async (template: LayerTemplateSummary) => {
    if (applyingId) return;
    setApplyingId(template.id);
    try {
      await onSelect(template);
      onClose();
    } finally {
      setApplyingId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await api.layerTemplates.delete(deleteTarget.id);
      setTemplates(prev => prev.filter(template => template.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch {
      showToast(t('layerTemplateDeleteFailed'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="effect-picker-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="effect-picker-modal">
        <div className="effect-picker-header">
          <span className="effect-picker-title">{t('chooseLayerTemplate')}</span>
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        {loading ? (
          <div className="effect-picker-empty">
            <Loader compact label={t('loading')} />
          </div>
        ) : error ? (
          <div className="effect-picker-empty">{t('layerTemplateLoadFailed')}</div>
        ) : templates.length === 0 ? (
          <div className="effect-picker-empty">{t('noLayerTemplates')}</div>
        ) : (
          <div className="effect-picker-grid">
            {templates.map(template => (
              <div
                key={template.id}
                className={`effect-card layer-template-card${applyingId ? ' layer-template-card--disabled' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => { void handleSelect(template); }}
                onKeyDown={e => { if (e.key === 'Enter') void handleSelect(template); }}
                title={template.name}
              >
                {canDelete && (
                  <button
                    className="layer-template-delete btn-icon"
                    title={t('deleteLayerTemplateTitle')}
                    disabled={Boolean(deletingId)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(template);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
                {template.thumbnailUrl ? (
                  <img className="effect-card-canvas layer-template-thumb" src={template.thumbnailUrl} alt="" />
                ) : (
                  <div className="effect-card-canvas layer-template-thumb layer-template-thumb--empty">
                    <Layers size={24} />
                  </div>
                )}
                <span className="effect-card-label">{template.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {deleteTarget && (
        <Modal title={t('deleteLayerTemplateTitle')} onClose={() => setDeleteTarget(null)}>
          <DangerConfirmContent
            warning={t('deleteLayerTemplateWarning')}
            context={deleteTarget.name}
            confirmLabel={t('deleteLayerTemplateConfirm')}
            cancelLabel={t('cancel')}
            confirmDisabled={deletingId === deleteTarget.id}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => void handleDeleteConfirm()}
          />
        </Modal>
      )}
    </div>
  );
}
