import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL, LEGAL_SECURITY_EMAIL } from '../config/siteMeta.js';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    title: 'Security Policy',
    intro:
      'This page describes implemented safeguards, baseline production requirements, incident handling, and vulnerability reporting procedure.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      rights: 'Data rights',
    },
    controlsTitle: '1. Implemented safeguards',
    controlsItems: [
      'Password hashing with bcrypt.',
      'HttpOnly refresh-token cookies for session authentication.',
      'Per-user ownership boundaries for stored project files.',
      'Server-side validation for authenticated API operations.',
    ],
    baselineTitle: '2. Production baseline requirements',
    baselineItems: [
      'HTTPS-only deployment and secure cookie flags.',
      'Strong JWT secrets managed through environment variables.',
      'Strict CORS allowlist policy.',
      'Rate limiting on authentication and rendering endpoints.',
      'Log redaction to prevent credential disclosure.',
    ],
    incidentsTitle: '3. Security incidents',
    incidentsBody:
      'If an incident affects personal data, containment and investigation procedures are initiated. Users and regulators are notified where required by applicable law.',
    reportTitle: '4. Vulnerability reporting',
    reportItems: [
      `Send reports to ${LEGAL_SECURITY_EMAIL} or ${LEGAL_CONTACT_EMAIL}.`,
      'Include affected endpoint or page, reproduction steps, and impact assessment.',
      'Provide non-destructive proof-of-concept information.',
      'Allow reasonable remediation time before public disclosure.',
    ],
    safeHarborTitle: '5. Safe harbor',
    safeHarborBody:
      'Good-faith research that avoids privacy harm, service disruption, and extortion is treated as authorized testing where legally permissible.',
    outScopeTitle: '6. Out of scope',
    outScopeItems: [
      'Social engineering and phishing of users or personnel.',
      'Automated traffic designed to degrade availability.',
      'Physical attacks on hosting infrastructure.',
      'Issues that require compromise of third-party accounts.',
    ],
    contactTitle: '7. Contact',
    contactBody: `Security contact: ${LEGAL_SECURITY_EMAIL}. General contact: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Политика безопасности',
    intro:
      'На этой странице описаны реализованные меры защиты, обязательные требования production-контура, порядок реагирования на инциденты и процедура сообщения об уязвимостях.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      rights: 'Права субъекта данных',
    },
    controlsTitle: '1. Реализованные меры защиты',
    controlsItems: [
      'Хеширование паролей с использованием bcrypt.',
      'HttpOnly cookie refresh-токена для аутентификации сессии.',
      'Разграничение доступа к файлам по владельцу проекта.',
      'Серверная валидация для аутентифицированных операций API.',
    ],
    baselineTitle: '2. Обязательные требования production',
    baselineItems: [
      'Использование только HTTPS и secure-флагов cookie.',
      'Надежные JWT-секреты в переменных окружения.',
      'Строгая политика CORS allowlist.',
      'Rate limiting для endpoints аутентификации и рендера.',
      'Редактирование логов для исключения утечки учетных данных.',
    ],
    incidentsTitle: '3. Инциденты безопасности',
    incidentsBody:
      'Если инцидент затрагивает персональные данные, выполняются процедуры локализации и расследования. Уведомления пользователей и регуляторов направляются в случаях, предусмотренных применимым правом.',
    reportTitle: '4. Сообщение об уязвимости',
    reportItems: [
      `Отчеты направляются на ${LEGAL_SECURITY_EMAIL} или ${LEGAL_CONTACT_EMAIL}.`,
      'Укажите затронутый endpoint или страницу, шаги воспроизведения и оценку воздействия.',
      'Предоставьте proof-of-concept без разрушения данных.',
      'Предоставьте разумный срок на исправление до публичного раскрытия.',
    ],
    safeHarborTitle: '5. Safe harbor',
    safeHarborBody:
      'Добросовестное исследование без нарушения приватности, доступности сервиса и без вымогательства рассматривается как разрешенное тестирование в пределах применимого права.',
    outScopeTitle: '6. Вне scope',
    outScopeItems: [
      'Социальная инженерия и фишинг пользователей или команды.',
      'Автоматизированный трафик, направленный на ухудшение доступности.',
      'Физические атаки на хостинг-инфраструктуру.',
      'Проблемы, требующие компрометации сторонних аккаунтов.',
    ],
    contactTitle: '7. Контакт',
    contactBody: `Security-контакт: ${LEGAL_SECURITY_EMAIL}. Общий контакт: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function SecurityPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/new', label: text.actions.app },
    { to: '/privacy', label: text.actions.privacy },
    { to: '/data-rights', label: text.actions.rights },
  ];
  const sections = [
    { title: text.controlsTitle, list: text.controlsItems },
    { title: text.baselineTitle, list: text.baselineItems },
    { title: text.incidentsTitle, body: text.incidentsBody },
    { title: text.reportTitle, list: text.reportItems },
    { title: text.safeHarborTitle, body: text.safeHarborBody },
    { title: text.outScopeTitle, list: text.outScopeItems },
    { title: text.contactTitle, body: text.contactBody },
  ];

  return (
    <LegalDocument
      actions={actions}
      intro={text.intro}
      sections={sections}
      title={text.title}
      updated={text.updated}
    />
  );
}
