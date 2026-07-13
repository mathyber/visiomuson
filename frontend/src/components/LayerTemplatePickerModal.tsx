import { useEffect, useRef, useState } from 'react';
import { Layers, Trash2, X } from 'lucide-react';
import { api, type LayerTemplateSummary, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from './Toast.js';
import Loader from './Loader.js';
import Modal from './Modal.js';
import DangerConfirmContent from './DangerConfirmContent.js';

interface CompositionEntry {
  id: string;
  kind: 'template' | 'composition';
}

interface Props {
  onSelect: (entry: CompositionEntry) => Promise<void> | void;
  onClose: () => void;
}

export default function LayerTemplatePickerModal({ onSelect, onClose }: Props) {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<LayerTemplateSummary[]>([]);
  const [compositions, setCompositions] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LayerTemplateSummary | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const canDelete = user?.role === 'admin';
  const [hoveredTemplateId, setHoveredTemplateId] = useState<string | null>(null);
  const hoverTimeoutRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(hoverTimeoutRef.current), []);

  // Delay starting the hover-preview video so quickly scanning the grid doesn't
  // spin up playback for every card the cursor passes over.
  const handleTemplateMouseEnter = (id: string) => {
    window.clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = window.setTimeout(() => setHoveredTemplateId(id), 120);
  };
  const handleTemplateMouseLeave = () => {
    window.clearTimeout(hoverTimeoutRef.current);
    setHoveredTemplateId(null);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    Promise.all([
      api.layerTemplates.list(),
      user ? api.projects.listCompositions() : Promise.resolve([]),
    ])
      .then(([templateItems, compositionItems]) => {
        if (cancelled) return;
        setTemplates(templateItems);
        setCompositions(compositionItems);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleSelect = async (entry: CompositionEntry) => {
    if (applyingKey) return;
    setApplyingKey(`${entry.kind}:${entry.id}`);
    try {
      await onSelect(entry);
      onClose();
    } finally {
      setApplyingKey(null);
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

  const isEmpty = templates.length === 0 && compositions.length === 0;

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
        ) : isEmpty ? (
          <div className="effect-picker-empty">{t('noLayerTemplates')}</div>
        ) : (
          <>
            {compositions.length > 0 && (
              <div className="effect-picker-section">
                <div className="effect-picker-section-title">{t('myCompositions')}</div>
                <div className="effect-picker-grid">
                  {compositions.map(project => (
                    <div
                      key={`composition:${project.id}`}
                      className={`effect-card layer-template-card${applyingKey ? ' layer-template-card--disabled' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => { void handleSelect({ id: project.id, kind: 'composition' }); }}
                      onKeyDown={e => { if (e.key === 'Enter') void handleSelect({ id: project.id, kind: 'composition' }); }}
                      title={project.name}
                    >
                      {project.thumbnailUrl ? (
                        <img className="effect-card-canvas layer-template-thumb" src={project.thumbnailUrl} alt="" />
                      ) : (
                        <div className="effect-card-canvas layer-template-thumb layer-template-thumb--empty">
                          <Layers size={24} />
                        </div>
                      )}
                      <span className="effect-card-label">{project.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {templates.length > 0 && (
              <div className="effect-picker-section">
                <div className="effect-picker-section-title">{t('commonCompositions')}</div>
                <div className="effect-picker-grid">
                  {templates.map(template => (
                    <div
                      key={`template:${template.id}`}
                      className={`effect-card layer-template-card${applyingKey ? ' layer-template-card--disabled' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => { void handleSelect({ id: template.id, kind: 'template' }); }}
                      onKeyDown={e => { if (e.key === 'Enter') void handleSelect({ id: template.id, kind: 'template' }); }}
                      onMouseEnter={() => handleTemplateMouseEnter(template.id)}
                      onMouseLeave={handleTemplateMouseLeave}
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
                      {hoveredTemplateId === template.id && template.previewClipUrl && (
                        <video
                          className="effect-card-canvas layer-template-preview-video"
                          src={template.previewClipUrl}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="none"
                          aria-hidden="true"
                        />
                      )}
                      <span className="effect-card-label">{template.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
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
