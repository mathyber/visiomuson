import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Cookie policy',
    title: 'How Visiomuson uses cookies',
    intro:
      'This page explains what cookies are used, why they are needed, and how users can control them.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      rights: 'Data rights',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Verify actual cookie names, durations, and flags in production environment before publishing.',
    whatTitle: '1. What are cookies',
    whatBody:
      'Cookies are small files stored in your browser. We use only technical cookies required for authentication and session continuity.',
    tableTitle: '2. Cookies we use',
    tableHead: ['Cookie', 'Provider', 'Purpose', 'Duration', 'Category'],
    tableRows: [
      ['refreshToken', 'Visiomuson', 'Authenticate and refresh user session', 'Up to 30 days', 'Strictly necessary'],
    ],
    legalTitle: '3. Legal basis',
    legalBody:
      'Strictly necessary authentication cookies are processed under contract performance and security interests. Consent banner is not required for these cookies in most EU jurisdictions.',
    controlsTitle: '4. User controls',
    controlsItems: [
      'You can clear cookies in browser settings at any time.',
      'Logging out removes the session cookie on the server side.',
      'Disabling necessary cookies may prevent login and account features.',
    ],
    futureTitle: '5. Future non-essential cookies',
    futureBody:
      'If analytics or marketing cookies are added later, we will introduce a consent mechanism before enabling them.',
    contactTitle: '6. Contact',
    contactBody: 'Questions about cookies: [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Политика cookie',
    title: 'Как Visiomuson использует cookie',
    intro:
      'На этой странице указано, какие cookie используются, зачем они нужны и как пользователь может ими управлять.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      rights: 'Права субъекта данных',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Проверьте фактические имена cookie, сроки хранения и флаги в production перед публикацией.',
    whatTitle: '1. Что такое cookie',
    whatBody:
      'Cookie — это небольшие файлы в браузере. Сейчас используются только технические cookie, необходимые для авторизации и поддержания сессии.',
    tableTitle: '2. Какие cookie используются',
    tableHead: ['Cookie', 'Провайдер', 'Назначение', 'Срок', 'Категория'],
    tableRows: [
      ['refreshToken', 'Visiomuson', 'Авторизация и обновление сессии пользователя', 'До 30 дней', 'Технически необходимая'],
    ],
    legalTitle: '3. Правовое основание',
    legalBody:
      'Технически необходимые cookie для аутентификации обрабатываются в рамках исполнения договора и обеспечения безопасности. Для таких cookie в большинстве юрисдикций ЕС отдельный consent-баннер не требуется.',
    controlsTitle: '4. Контроль пользователя',
    controlsItems: [
      'Cookie можно удалить в настройках браузера в любое время.',
      'Выход из аккаунта удаляет серверную сессию.',
      'Отключение необходимых cookie может сделать вход и работу аккаунта недоступными.',
    ],
    futureTitle: '5. Будущие не-обязательные cookie',
    futureBody:
      'Если позже будут добавлены аналитические или маркетинговые cookie, до их включения появится механизм согласия.',
    contactTitle: '6. Контакты',
    contactBody: 'Вопросы по cookie: [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function CookiesPage() {
  const { lang } = useT();
  const text = copy[lang];

  return (
    <main className="privacy-page">
      <div className="privacy-shell">
        <section className="privacy-hero">
          <p className="privacy-badge">{text.badge}</p>
          <h1>{text.title}</h1>
          <p className="privacy-lead">{text.intro}</p>
          <div className="privacy-actions">
            <Link to="/new" className="privacy-btn privacy-btn--primary">{text.actions.app}</Link>
            <Link to="/privacy" className="privacy-btn">{text.actions.privacy}</Link>
            <Link to="/data-rights" className="privacy-btn">{text.actions.rights}</Link>
          </div>
        </section>

        <section className="privacy-warning">
          <h2>{text.warningTitle}</h2>
          <p>{text.warningBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.whatTitle}</h2>
          <p>{text.whatBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.tableTitle}</h2>
          <table>
            <thead>
              <tr>
                {text.tableHead.map((head) => <th key={head}>{head}</th>)}
              </tr>
            </thead>
            <tbody>
              {text.tableRows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell) => <td key={cell}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="privacy-block">
          <h2>{text.legalTitle}</h2>
          <p>{text.legalBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.controlsTitle}</h2>
          <ul>
            {text.controlsItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.futureTitle}</h2>
          <p>{text.futureBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.contactTitle}</h2>
          <p>{text.contactBody}</p>
          <p className="privacy-updated">{text.updated}</p>
        </section>
      </div>
    </main>
  );
}
