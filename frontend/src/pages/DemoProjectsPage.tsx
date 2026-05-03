import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import Loader from '../components/Loader.js';

function previewLetter(name: string): string {
  const s = name.trim();
  return s ? s[0]!.toUpperCase() : '?';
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
              <Link
                key={project.id}
                to={`/demo-projects/${project.id}`}
                className="project-card demo-project-card"
              >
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
                <div className="project-card-body">
                  <div className="project-card-name">{project.name}</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
