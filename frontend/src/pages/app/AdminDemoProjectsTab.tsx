import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ExternalLink, Film, GripVertical, Layers, X } from 'lucide-react';
import { api, type ProjectSummary } from '../../api/client.js';
import { useT } from '../../i18n/index.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../../visualizer/transform.js';
import { generatePreviewClip } from '../../offline/generatePreviewClip.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR } from '@shared/audioDefaults.js';
import { formatDateTime } from '../../utils/formatDateTime.js';

const Modal = lazy(() => import('../../components/Modal.js'));
const DangerConfirmContent = lazy(() => import('../../components/DangerConfirmContent.js'));

export default function AdminDemoProjectsTab() {
  const { t } = useT();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [layerCounts, setLayerCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [unpublishing, setUnpublishing] = useState(false);
  const [unpublishTarget, setUnpublishTarget] = useState<ProjectSummary | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const loadProjects = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await api.demoProjects.list();
      setProjects(items);
      const counts = await Promise.all(
        items.map(async (item) => {
          try {
            const project = await api.demoProjects.get(item.id);
            const layers = project.settings?.layers;
            return [item.id, Array.isArray(layers) ? layers.length : 0] as const;
          } catch {
            return [item.id, 0] as const;
          }
        }),
      );
      setLayerCounts(Object.fromEntries(counts));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminDemoProjectsLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const handleGeneratePreviewClip = async (item: ProjectSummary) => {
    if (generatingId) return;
    setGeneratingId(item.id);
    setError('');
    try {
      const project = await api.projects.get(item.id);
      const s = project.settings;
      const transform: EffectTransform = { ...DEFAULT_TRANSFORM, ...(s.transform as Partial<EffectTransform>) };
      const blob = await generatePreviewClip({
        layers: s.layers,
        transform,
        cropToDefaultRatio: s.cropToDefaultRatio,
        backgroundColor: typeof s.backgroundColor === 'string' ? s.backgroundColor : DEFAULT_BACKGROUND_COLOR,
        sensitivity: typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY,
        smoothing: typeof s.smoothing === 'number' && Number.isFinite(s.smoothing) ? s.smoothing : DEFAULT_AUDIO_SMOOTHING,
        crossingDetectors: s.crossingDetectors,
        aspectRatio: typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9',
      });
      await api.projects.uploadPreviewClip(item.id, blob);
      setProjects(prev => prev.map(p => p.id === item.id
        ? { ...p, previewClipUrl: `/api/demo-projects/${item.id}/preview-clip?t=${Date.now()}` }
        : p));
      showToast(t('demoPreviewClipGenerated'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('demoPreviewClipFailed'), 'error');
    } finally {
      setGeneratingId(null);
    }
  };

  const handleReorder = (from: number, to: number) => {
    setProjects((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      api.projects.reorderDemo(next.map((p) => p.id)).catch(() => {
        showToast(t('demoReorderFailed'), 'error');
      });
      return next;
    });
  };

  const handleUnpublishConfirm = async () => {
    if (!unpublishTarget) return;
    setUnpublishing(true);
    setError('');
    try {
      await api.projects.update(unpublishTarget.id, { isDemoProject: false });
      setProjects(prev => prev.filter(item => item.id !== unpublishTarget.id));
      setLayerCounts(prev => {
        const next = { ...prev };
        delete next[unpublishTarget.id];
        return next;
      });
      setUnpublishTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('adminDemoProjectsUnpublishFailed'));
    } finally {
      setUnpublishing(false);
    }
  };

  return (
    <TabContentBlock
      label="adminDemoProjectsTitle"
      loading={loading}
      noData={projects.length === 0 && t('adminDemoProjectsNoItems')}
      onClickButton={() => void loadProjects()}
      buttonLabel="adminDemoProjectsRefresh"
      description={`${t('adminDemoProjectsTotal')}: ${projects.length}`}
      error={error}
    >
      <div className="dashboard-grid">
        {projects.map((project, index) => (
          <article
            key={project.id}
            className={`project-card admin-template-card${dragOverIdx === index ? ' demo-project-card--drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOverIdx(index); }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIdxRef.current !== null && dragIdxRef.current !== index) {
                handleReorder(dragIdxRef.current, index);
              }
              dragIdxRef.current = null;
              setDragOverIdx(null);
            }}
            onDragEnd={() => { dragIdxRef.current = null; setDragOverIdx(null); }}
          >
            <div
              className="demo-project-drag-handle btn-icon"
              title={t('demoReorderDragHandle')}
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = index; }}
            >
              <GripVertical size={14} />
            </div>
            {project.thumbnailUrl ? (
              <img
                className="project-card-thumb"
                src={project.thumbnailUrl}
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
              <div className="project-card-name" title={project.name}>{project.name}</div>
              <div className="project-card-meta">
                <Layers size={12} />
                <span>{t('adminLayerTemplatesLayerCount')}: {layerCounts[project.id] ?? 0}</span>
              </div>
            </div>
            <div className="project-card-footer">
              <div className="project-card-meta">
                <Clock size={12} />
                <span>{formatDateTime(project.updatedAt)}</span>
              </div>
              <div className="project-card-actions">
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('adminDemoProjectsOpenProject')}
                  onClick={() => navigate(`/projects/${project.id}`)}
                >
                  <ExternalLink size={14} />
                </button>
                <button
                  className="project-card-delete project-card-copy btn-icon"
                  title={t('demoGeneratePreviewClip')}
                  disabled={generatingId === project.id}
                  onClick={() => void handleGeneratePreviewClip(project)}
                >
                  <Film size={14} />
                </button>
                <button
                  className="project-card-delete btn-icon"
                  title={t('demoUnpublishFromCatalog')}
                  onClick={() => setUnpublishTarget(project)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {unpublishTarget && (
        <Suspense fallback={null}>
          <Modal title={t('demoUnpublishFromCatalog')} onClose={() => setUnpublishTarget(null)}>
            <DangerConfirmContent
              warning={t('adminDemoProjectsUnpublishWarning')}
              context={unpublishTarget.name}
              confirmLabel={t('demoUnpublishFromCatalog')}
              cancelLabel={t('cancel')}
              confirmDisabled={unpublishing}
              onCancel={() => setUnpublishTarget(null)}
              onConfirm={() => void handleUnpublishConfirm()}
            />
          </Modal>
        </Suspense>
      )}
    </TabContentBlock>
  );
}
