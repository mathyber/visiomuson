import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GripVertical } from 'lucide-react';
import { api, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { useToast } from '../components/Toast.js';
import Loader from '../components/Loader.js';

function previewLetter(name: string): string {
  const s = name.trim();
  return s ? s[0]!.toUpperCase() : '?';
}

interface DemoProjectCardProps {
  project: ProjectSummary;
  index: number;
  isAdmin: boolean;
  dragOverIdx: number | null;
  dragIdxRef: React.MutableRefObject<number | null>;
  setDragOverIdx: (value: number | null) => void;
  onReorder: (from: number, to: number) => void;
  reorderTitle: string;
}

function DemoProjectCard({
  project,
  index,
  isAdmin,
  dragOverIdx,
  dragIdxRef,
  setDragOverIdx,
  onReorder,
  reorderTitle,
}: DemoProjectCardProps) {
  const [hovered, setHovered] = useState(false);
  const hoverTimeoutRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(hoverTimeoutRef.current), []);

  // Delay starting the live preview so quickly scanning the grid doesn't spin up
  // a render loop (and a project fetch) for every card the cursor passes over.
  const handleMouseEnter = () => {
    window.clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = window.setTimeout(() => setHovered(true), 120);
  };
  const handleMouseLeave = () => {
    window.clearTimeout(hoverTimeoutRef.current);
    setHovered(false);
  };

  return (
    <Link
      to={`/demo-projects/${project.id}`}
      className={`project-card demo-project-card${dragOverIdx === index ? ' demo-project-card--drag-over' : ''}`}
      draggable={false}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onDragOver={isAdmin ? (e) => { e.preventDefault(); setDragOverIdx(index); } : undefined}
      onDrop={isAdmin ? (e) => {
        e.preventDefault();
        if (dragIdxRef.current !== null && dragIdxRef.current !== index) {
          onReorder(dragIdxRef.current, index);
        }
        dragIdxRef.current = null;
        setDragOverIdx(null);
      } : undefined}
      onDragEnd={isAdmin ? () => { dragIdxRef.current = null; setDragOverIdx(null); } : undefined}
    >
      {isAdmin && (
        <div
          className="demo-project-drag-handle btn-icon"
          title={reorderTitle}
          draggable
          onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; dragIdxRef.current = index; }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
          <GripVertical size={14} />
        </div>
      )}
      <div className="demo-project-card-thumb-wrap">
        {project.thumbnailUrl ? (
          <img
            className="project-card-thumb"
            src={project.thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div
            className="project-card-thumb admin-template-thumb-empty demo-project-card-thumb-empty"
            aria-hidden
          >
            <span>{previewLetter(project.name)}</span>
          </div>
        )}
        {hovered && project.previewClipUrl && (
          <video
            key={project.id}
            className="demo-project-preview-video"
            src={project.previewClipUrl}
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="project-card-body">
        <div className="project-card-name">{project.name}</div>
      </div>
    </Link>
  );
}

export default function DemoProjectsPage() {
  const { t } = useT();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  useEffect(() => {
    api.demoProjects.list()
      .then(setProjects)
      .catch(() => setProjects([]))
      .finally(() => setLoading(false));
  }, []);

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

  return (
    <div className="demo-projects-page">
      <div className="tab-content-block">
        <header className="tab-content-block-header">
          <h1 className="tab-content-block-title">{t('demoProjectsTitle')}</h1>
        </header>
        <p className="tab-content-block-description">{t('demoProjectsSubtitle')}</p>

        {loading && (
          <div className="demo-projects-loading">
            <Loader label={t('loading')} />
          </div>
        )}

        {!loading && projects.length === 0 && (
          <p className="tab-content-block-description demo-projects-empty">{t('demoProjectsEmpty')}</p>
        )}

        {!loading && projects.length > 0 && (
          <div className="dashboard-grid">
            {projects.map((project, index) => (
              <DemoProjectCard
                key={project.id}
                project={project}
                index={index}
                isAdmin={isAdmin}
                dragOverIdx={dragOverIdx}
                dragIdxRef={dragIdxRef}
                setDragOverIdx={setDragOverIdx}
                onReorder={handleReorder}
                reorderTitle={t('demoReorderDragHandle')}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
