import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ProjectSummary } from '../api/client.js';
import { useT } from '../i18n/index.js';
import Loader from '../components/Loader.js';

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
    <div className="landing-page">
      <div className="landing-main">
        <div className="landing-hero">
          <div className="landing-copy">
            <h1 className="landing-headline">{t('demoProjectsTitle')}</h1>
            <p className="landing-subline">{t('demoProjectsSubtitle')}</p>
          </div>
          <div className="landing-cards">
            {loading && <Loader label={t('loading')} />}
            {!loading && projects.length === 0 && <div>{t('noProjects')}</div>}
            {!loading && projects.map((project) => (
              <article key={project.id} className="landing-card">
                <h3>{project.name}</h3>
                <p>{new Date(project.updatedAt).toLocaleString()}</p>
                <Link to={`/demo-projects/${project.id}`} className="landing-btn">
                  {t('openProject')}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
