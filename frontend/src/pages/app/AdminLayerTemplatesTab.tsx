import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ExternalLink, Layers, Trash2 } from 'lucide-react';
import { api, type LayerTemplateSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import TabContentBlock from '../../components/TabContentBlock.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

export default function AdminLayerTemplatesTab() {
  const { t } = useT();
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<LayerTemplateSummary[]>([]);
  const [layerCounts, setLayerCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LayerTemplateSummary | null>(null);
  const [error, setError] = useState('');

  const loadTemplates = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.layerTemplates.list();
      setTemplates(items);
      const counts = await Promise.all(
        items.map(async (item) => {
          try {
            const template = await api.layerTemplates.get(item.id);
            return [item.id, template.layers.length] as const;
          } catch {
            return [item.id, 0] as const;
          }
        }),
      );
      setLayerCounts(Object.fromEntries(counts));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminLayerTemplatesLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTemplates();
  }, []);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.layerTemplates.delete(deleteTarget.id);
      setTemplates(prev => prev.filter(item => item.id !== deleteTarget.id));
      setLayerCounts(prev => {
        const next = { ...prev };
        delete next[deleteTarget.id];
        return next;
      });
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminLayerTemplatesDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <TabContentBlock
      label="adminLayerTemplatesTitle"
      loading={loading}
      noData={templates.length === 0 && t('adminLayerTemplatesNoItems')}
      onClickButton={() => void loadTemplates()}
      buttonLabel="adminLayerTemplatesRefresh"
      description={`${t('adminLayerTemplatesTotal')}: ${templates.length}`}
      error={error}
    >
      <div className="dashboard-grid">
        {templates.map(template => (
          <article key={template.id} className="project-card admin-template-card">
            {template.thumbnailUrl ? (
              <img
                className="project-card-thumb"
                src={template.thumbnailUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="project-card-thumb admin-template-thumb-empty">
                <Layers size={24} />
              </div>
            )}
            <div className="project-card-body">
              <div className="project-card-name" title={template.name}>{template.name}</div>
              <div className="project-card-meta">
                <Layers size={12} />
                <span>{t('adminLayerTemplatesLayerCount')}: {layerCounts[template.id] ?? 0}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(template.updatedAt)}</span>
              </div>
              <div className="project-card-actions">
                {template.sourceProjectId && (
                  <button
                    className="project-card-delete project-card-copy btn-icon"
                    title={t('adminLayerTemplatesOpenProject')}
                    onClick={() => navigate(`/projects/${template.sourceProjectId}`)}
                  >
                    <ExternalLink size={14} />
                  </button>
                )}
                <button
                  className="project-card-delete btn-icon"
                  title={t('deleteLayerTemplateTitle')}
                  onClick={() => setDeleteTarget(template)}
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
          <Modal title={t('deleteLayerTemplateTitle')} onClose={() => setDeleteTarget(null)}>
            <DangerConfirmContent
              warning={t('deleteLayerTemplateWarning')}
              context={deleteTarget.name}
              confirmLabel={t('deleteLayerTemplateConfirm')}
              cancelLabel={t('cancel')}
              confirmDisabled={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void handleDeleteConfirm()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}

