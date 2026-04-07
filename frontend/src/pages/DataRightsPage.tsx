import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Data subject rights',
    title: 'How to exercise privacy rights',
    intro:
      'Use this page to request access, correction, deletion, portability, or objection regarding your personal data.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      cookies: 'Cookie policy',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Ensure account deletion and export features are fully implemented before claiming self-service availability.',
    rightsTitle: '1. Available rights',
    rightsHead: ['Right', 'What it means', 'How to request'],
    rightsRows: [
      ['Access', 'Get confirmation and copy of your personal data', 'Email [CONTACT EMAIL]'],
      ['Rectification', 'Correct inaccurate account data', 'Profile settings or email request'],
      ['Erasure', 'Delete account and associated data', 'Account deletion flow or email request'],
      ['Portability', 'Receive structured export of core data', 'Email [CONTACT EMAIL]'],
      ['Objection/restriction', 'Limit certain processing scenarios', 'Email [CONTACT EMAIL]'],
    ],
    verifyTitle: '2. Identity verification',
    verifyBody:
      'Before processing sensitive requests, we may ask for account verification to prevent unauthorized access to personal data.',
    timingTitle: '3. Response timelines',
    timingItems: [
      'GDPR requests: usually within 30 calendar days.',
      '152-FZ requests: usually within 30 calendar days.',
      'Complex requests may require extension where law permits, with notification.',
    ],
    denyTitle: '4. When requests can be denied',
    denyItems: [
      'Insufficient identity verification.',
      'Repeated or manifestly unfounded requests.',
      'Legal retention obligations requiring temporary data preservation.',
    ],
    appealTitle: '5. Complaint and escalation',
    appealBody:
      'If you disagree with our response, you can escalate to your local data protection authority.',
    contactTitle: '6. Contact',
    contactBody: 'Privacy requests: [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Права субъекта данных',
    title: 'Как реализовать права на персональные данные',
    intro:
      'Через эту страницу можно запросить доступ, исправление, удаление, переносимость или ограничение обработки персональных данных.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      cookies: 'Политика cookie',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Проверьте, что функции удаления аккаунта и экспорта данных реально реализованы до публикации этого текста.',
    rightsTitle: '1. Какие права доступны',
    rightsHead: ['Право', 'Суть', 'Как запросить'],
    rightsRows: [
      ['Доступ', 'Получить подтверждение и копию персональных данных', 'Email на [CONTACT EMAIL]'],
      ['Исправление', 'Исправить неточные данные аккаунта', 'Настройки профиля или запрос по email'],
      ['Удаление', 'Удалить аккаунт и связанные данные', 'Функция удаления аккаунта или запрос по email'],
      ['Переносимость', 'Получить структурированный экспорт ключевых данных', 'Email на [CONTACT EMAIL]'],
      ['Возражение/ограничение', 'Ограничить отдельные сценарии обработки', 'Email на [CONTACT EMAIL]'],
    ],
    verifyTitle: '2. Проверка личности',
    verifyBody:
      'Перед выполнением чувствительных запросов мы можем запросить подтверждение личности, чтобы исключить несанкционированный доступ к данным.',
    timingTitle: '3. Сроки ответа',
    timingItems: [
      'Запросы по GDPR: обычно до 30 календарных дней.',
      'Запросы по 152-ФЗ: обычно до 30 календарных дней.',
      'Сложные запросы могут быть продлены в рамках закона с уведомлением заявителя.',
    ],
    denyTitle: '4. Когда запрос может быть отклонён',
    denyItems: [
      'Невозможно подтвердить личность заявителя.',
      'Повторяющиеся или заведомо необоснованные запросы.',
      'Обязательные по закону сроки хранения, требующие временного сохранения данных.',
    ],
    appealTitle: '5. Жалоба и эскалация',
    appealBody:
      'Если вы не согласны с результатом обработки запроса, можно обратиться в уполномоченный орган по защите данных.',
    contactTitle: '6. Контакты',
    contactBody: 'Запросы по персональным данным: [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function DataRightsPage() {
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
            <Link to="/cookies" className="privacy-btn">{text.actions.cookies}</Link>
          </div>
        </section>

        <section className="privacy-warning">
          <h2>{text.warningTitle}</h2>
          <p>{text.warningBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.rightsTitle}</h2>
          <table>
            <thead>
              <tr>
                {text.rightsHead.map((head) => <th key={head}>{head}</th>)}
              </tr>
            </thead>
            <tbody>
              {text.rightsRows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell) => <td key={cell}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="privacy-block">
          <h2>{text.verifyTitle}</h2>
          <p>{text.verifyBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.timingTitle}</h2>
          <ul>
            {text.timingItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.denyTitle}</h2>
          <ul>
            {text.denyItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.appealTitle}</h2>
          <p>{text.appealBody}</p>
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
