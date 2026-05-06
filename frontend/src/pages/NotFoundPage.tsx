import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const copy = {
  en: {
    status: '404',
    title: 'Page not found',
    body: 'The address might be outdated, mistyped, or removed.',
    actions: {
      home: 'Go to home',
      guide: 'Open guide',
      app: 'Open app',
    },
  },
  ru: {
    status: '404',
    title: 'Страница не найдена',
    body: 'Адрес может быть устаревшим, введён с ошибкой или удалён.',
    actions: {
      home: 'На главную',
      guide: 'Открыть гайд',
      app: 'Открыть приложение',
    },
  },
} as const;

export default function NotFoundPage() {
  const { lang } = useT();
  const text = copy[lang];

  return (
    <main className="not-found-page">
      <section className="not-found-shell">
        <p className="not-found-status">{text.status}</p>
        <h1>{text.title}</h1>
        <p className="not-found-body">{text.body}</p>
        <div className="not-found-actions">
          <Link to="/" className="not-found-btn not-found-btn--primary">{text.actions.home}</Link>
          <Link to="/guide" className="not-found-btn">{text.actions.guide}</Link>
          <Link to="/projects/new" className="not-found-btn">{text.actions.app}</Link>
        </div>
      </section>
    </main>
  );
}
