import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import Loader from '../components/Loader.js';

function previewLetter(name: string): string {
  const s = name.trim();
  return s ? s[0]!.toUpperCase() : '?';
}

function DemoProjectCard({ project }: { project: ProjectSummary }) {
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
      className="project-card demo-project-card"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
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
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.demoProjects.list()
      .then(setProjects)
      .catch(() => setProjects([]))
      .finally(() => setLoading(false));
  }, []);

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
            {projects.map((project) => (
              <DemoProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
