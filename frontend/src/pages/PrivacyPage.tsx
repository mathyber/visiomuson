import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Privacy policy',
    title: 'How Visiomuson handles your data',
    intro:
      'This page describes what data we process, why we process it, and what controls you have.',
    actions: {
      app: 'Back to app',
      guide: 'Open guide',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Replace [OPERATOR NAME] and [CONTACT EMAIL] with real legal operator details.',
    whoTitle: '1. Data controller',
    whoBody:
      'Visiomuson is operated by [OPERATOR NAME]. Contact for privacy requests: [CONTACT EMAIL].',
    collectTitle: '2. What we collect',
    collectItems: [
      'Account data: email and password hash.',
      'Project data: names, visual settings, layer configuration.',
      'Uploaded media: audio files and images attached to projects.',
      'Render outputs: generated video files and thumbnails.',
      'Session security data: refresh token cookie for authentication.',
    ],
    basisTitle: '3. Legal basis',
    basisBody:
      'Processing is based on contract performance: data is processed to provide the service you requested.',
    retentionTitle: '4. Retention',
    retentionHead: ['Data category', 'Retention'],
    retentionRows: [
      ['Account data', 'Until account deletion'],
      ['Projects and settings', 'Until user deletion'],
      ['Uploaded files', 'Until project/account deletion'],
      ['Render output files', 'Up to 24 hours after completion'],
      ['refreshToken cookie', 'Up to 30 days'],
    ],
    thirdTitle: '5. Third parties',
    thirdBody:
      'Google Fonts may be requested from fonts.googleapis.com when you explicitly choose a Google font. We do not use analytics or ad trackers.',
    cookiesTitle: '6. Cookies',
    cookiesHead: ['Cookie', 'Purpose', 'Duration', 'Type'],
    cookiesRows: [
      ['refreshToken', 'Session authentication', '30 days', 'Strictly necessary'],
    ],
    rightsTitle: '7. Your rights',
    rightsItems: [
      'Access and portability: request your data copy via [CONTACT EMAIL].',
      'Rectification: update account credentials in profile settings.',
      'Erasure: delete account from profile settings (irreversible).',
      'Complaint: contact your national data protection authority.',
    ],
    securityTitle: '8. Security',
    securityItems: [
      'Passwords are hashed with bcrypt.',
      'Tokens use signed HttpOnly cookies.',
      'User files are stored in isolated per-user directories.',
      'Production deployments must use HTTPS.',
    ],
    contactTitle: '9. Contact',
    contactBody: 'For privacy questions or requests, email [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Политика конфиденциальности',
    title: 'Как Visiomuson работает с данными',
    intro:
      'На этой странице указано, какие данные обрабатываются, для каких целей и какие у вас есть права.',
    actions: {
      app: 'Вернуться в приложение',
      guide: 'Открыть гайд',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Замените [OPERATOR NAME] и [CONTACT EMAIL] на реальные данные оператора.',
    whoTitle: '1. Оператор данных',
    whoBody:
      'Оператором Visiomuson является [OPERATOR NAME]. Контакт по вопросам приватности: [CONTACT EMAIL].',
    collectTitle: '2. Какие данные мы собираем',
    collectItems: [
      'Данные аккаунта: email и хеш пароля.',
      'Данные проектов: названия, визуальные настройки, конфигурация слоев.',
      'Загруженные файлы: аудио и изображения в проектах.',
      'Результаты рендера: готовые видеофайлы и миниатюры.',
      'Данные сессии: cookie refreshToken для авторизации.',
    ],
    basisTitle: '3. Правовое основание',
    basisBody:
      'Обработка выполняется на основании исполнения договора: данные нужны для предоставления запрошенного вами сервиса.',
    retentionTitle: '4. Сроки хранения',
    retentionHead: ['Категория данных', 'Срок хранения'],
    retentionRows: [
      ['Данные аккаунта', 'До удаления аккаунта'],
      ['Проекты и настройки', 'До удаления пользователем'],
      ['Загруженные файлы', 'До удаления проекта/аккаунта'],
      ['Файлы рендера', 'До 24 часов после завершения'],
      ['cookie refreshToken', 'До 30 дней'],
    ],
    thirdTitle: '5. Третьи стороны',
    thirdBody:
      'Google Fonts может использоваться через fonts.googleapis.com только если вы сами выбираете Google-шрифт. Аналитические и рекламные трекеры не используются.',
    cookiesTitle: '6. Cookie',
    cookiesHead: ['Cookie', 'Назначение', 'Срок', 'Тип'],
    cookiesRows: [
      ['refreshToken', 'Авторизация сессии', '30 дней', 'Технически необходимая'],
    ],
    rightsTitle: '7. Ваши права',
    rightsItems: [
      'Доступ и переносимость: можно запросить копию данных через [CONTACT EMAIL].',
      'Исправление: изменяйте данные аккаунта в настройках профиля.',
      'Удаление: аккаунт можно удалить в профиле (необратимо).',
      'Жалоба: можно обратиться в национальный орган по защите данных.',
    ],
    securityTitle: '8. Безопасность',
    securityItems: [
      'Пароли хешируются bcrypt.',
      'Токены передаются в подписанных HttpOnly cookie.',
      'Файлы пользователей хранятся в изолированных директориях.',
      'В продакшене должен использоваться HTTPS.',
    ],
    contactTitle: '9. Контакт',
    contactBody: 'По вопросам приватности и запросам пишите на [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function PrivacyPage() {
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
            <Link to="/guide" className="privacy-btn">{text.actions.guide}</Link>
          </div>
        </section>

        <section className="privacy-warning">
          <h2>{text.warningTitle}</h2>
          <p>{text.warningBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.whoTitle}</h2>
          <p>{text.whoBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.collectTitle}</h2>
          <ul>
            {text.collectItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.basisTitle}</h2>
          <p>{text.basisBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.retentionTitle}</h2>
          <table>
            <thead>
              <tr>
                <th>{text.retentionHead[0]}</th>
                <th>{text.retentionHead[1]}</th>
              </tr>
            </thead>
            <tbody>
              {text.retentionRows.map(([a, b]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="privacy-block">
          <h2>{text.thirdTitle}</h2>
          <p>{text.thirdBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.cookiesTitle}</h2>
          <table>
            <thead>
              <tr>
                {text.cookiesHead.map((head) => <th key={head}>{head}</th>)}
              </tr>
            </thead>
            <tbody>
              {text.cookiesRows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell) => <td key={cell}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="privacy-block">
          <h2>{text.rightsTitle}</h2>
          <ul>
            {text.rightsItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.securityTitle}</h2>
          <ul>
            {text.securityItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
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
