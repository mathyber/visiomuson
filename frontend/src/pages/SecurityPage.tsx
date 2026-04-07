import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Security',
    title: 'Security practices and vulnerability reporting',
    intro:
      'This page outlines technical safeguards and how security researchers can report vulnerabilities responsibly.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      rights: 'Data rights',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Adjust this page to match real controls in production. Do not claim controls that are not implemented.',
    controlsTitle: '1. Current safeguards',
    controlsItems: [
      'Password hashing with bcrypt.',
      'HttpOnly refresh token cookies for session auth.',
      'Per-user file ownership boundaries in project storage.',
      'Server-side validation for authenticated API operations.',
    ],
    baselineTitle: '2. Required production baseline',
    baselineItems: [
      'HTTPS-only deployment and secure cookie flags.',
      'Strong JWT secrets from environment variables.',
      'Strict CORS allowlist instead of reflection.',
      'Rate limiting on authentication and render endpoints.',
      'Log redaction to avoid storing credentials in plaintext.',
    ],
    incidentsTitle: '3. Security incidents',
    incidentsBody:
      'If a security incident affects personal data, we investigate, contain impact, and notify users/regulators when required by law.',
    reportTitle: '4. Report a vulnerability',
    reportItems: [
      'Send report to [SECURITY EMAIL] or [CONTACT EMAIL].',
      'Include affected endpoint/page, repro steps, and impact.',
      'Provide proof-of-concept that avoids data destruction.',
      'Allow reasonable time for remediation before disclosure.',
    ],
    safeHarborTitle: '5. Research safe harbor',
    safeHarborBody:
      'Good-faith research that avoids privacy harm, service disruption, or extortion will be treated as authorized testing where legally possible.',
    outScopeTitle: '6. Out of scope',
    outScopeItems: [
      'Social engineering and phishing of users or staff.',
      'Automated traffic that degrades service availability.',
      'Physical attacks against hosting infrastructure.',
      'Issues requiring compromised third-party accounts.',
    ],
    contactTitle: '7. Contact',
    contactBody: 'Security contact: [SECURITY EMAIL]. General contact: [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Безопасность',
    title: 'Практики безопасности и приём сообщений об уязвимостях',
    intro:
      'Здесь описаны технические меры защиты и порядок ответственного раскрытия уязвимостей.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      rights: 'Права субъекта данных',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Синхронизируйте страницу с реальными production-мерами. Не заявляйте то, что фактически не реализовано.',
    controlsTitle: '1. Текущие меры защиты',
    controlsItems: [
      'Хеширование паролей через bcrypt.',
      'HttpOnly cookie refresh-токена для сессий.',
      'Изоляция пользовательских файлов по владельцу проекта.',
      'Серверная валидация для операций в API.',
    ],
    baselineTitle: '2. Обязательный production-baseline',
    baselineItems: [
      'Только HTTPS и secure-флаги для cookie.',
      'Надёжные JWT-секреты из переменных окружения.',
      'Строгий CORS allowlist вместо отражения Origin.',
      'Rate limiting на auth и render endpoints.',
      'Редактирование логов, чтобы не хранить креды в открытом виде.',
    ],
    incidentsTitle: '3. Инциденты безопасности',
    incidentsBody:
      'Если инцидент затрагивает персональные данные, мы проводим расследование, локализуем последствия и уведомляем пользователей/регуляторов в случаях, предусмотренных законом.',
    reportTitle: '4. Как сообщить об уязвимости',
    reportItems: [
      'Отправьте отчёт на [SECURITY EMAIL] или [CONTACT EMAIL].',
      'Укажите endpoint/страницу, шаги воспроизведения и потенциальный ущерб.',
      'Добавьте proof-of-concept без разрушения данных.',
      'Дайте разумный срок на исправление до публичного раскрытия.',
    ],
    safeHarborTitle: '5. Safe harbor для исследователей',
    safeHarborBody:
      'Добросовестное исследование без нарушения приватности, отказа сервиса и вымогательства рассматривается как разрешённое тестирование в пределах применимого права.',
    outScopeTitle: '6. Вне scope',
    outScopeItems: [
      'Социальная инженерия и фишинг пользователей или команды.',
      'Автоматизированные атаки, ухудшающие доступность сервиса.',
      'Физические атаки на хостинг-инфраструктуру.',
      'Проблемы, требующие взлома сторонних аккаунтов.',
    ],
    contactTitle: '7. Контакты',
    contactBody: 'Security-контакт: [SECURITY EMAIL]. Общий контакт: [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function SecurityPage() {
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
          <h2>{text.controlsTitle}</h2>
          <ul>
            {text.controlsItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.baselineTitle}</h2>
          <ul>
            {text.baselineItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.incidentsTitle}</h2>
          <p>{text.incidentsBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.reportTitle}</h2>
          <ul>
            {text.reportItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.safeHarborTitle}</h2>
          <p>{text.safeHarborBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.outScopeTitle}</h2>
          <ul>
            {text.outScopeItems.map((item) => <li key={item}>{item}</li>)}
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
