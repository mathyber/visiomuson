import { useT } from '../i18n/index.js';
import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR_NAME } from '../config/siteMeta.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    title: 'Privacy Policy',
    intro:
      'This policy defines the categories of personal data processed in Visiomuson, purposes of processing, legal grounds, retention periods, and user rights.',
    actions: {
      app: 'Back to app',
      guide: 'Open guide',
    },
    whoTitle: '1. Data controller',
    whoBody:
      `The data controller for Visiomuson is ${LEGAL_OPERATOR_NAME}. Privacy contact: ${LEGAL_CONTACT_EMAIL}.`,
    collectTitle: '2. Categories of personal data',
    collectItems: [
      'Account identifiers: email address and password hash.',
      'Project content: project names, visual settings, and layer configuration.',
      'User uploads: audio files and images attached to projects.',
      'Generated outputs: rendered video files and thumbnails.',
      'Session data: authentication cookie `refreshToken`.',
    ],
    purposeTitle: '3. Purposes of processing',
    purposeItems: [
      'Account registration, authentication, and access control.',
      'Storage and synchronization of user projects.',
      'Processing uploaded media and generating render outputs.',
      'Service security, incident response, and abuse prevention.',
    ],
    basisTitle: '4. Legal basis',
    basisBody:
      'Processing is based on contract performance and legitimate interests related to service security and integrity.',
    retentionTitle: '5. Retention periods',
    retentionHead: ['Data category', 'Retention'],
    retentionRows: [
      ['Account data', 'Until account deletion'],
      ['Projects and settings', 'Until user deletion'],
      ['Uploaded media', 'Until project or account deletion'],
      ['Render output files', 'Up to 24 hours after completion'],
      ['refreshToken cookie', 'Up to 30 days'],
    ],
    thirdTitle: '6. Third-party services',
    thirdBody:
      'Google Fonts may be requested from fonts.googleapis.com only when a Google font is explicitly selected by the user. Analytics and advertising trackers are not used.',
    cookiesTitle: '7. Cookies',
    cookiesHead: ['Cookie', 'Purpose', 'Duration', 'Type'],
    cookiesRows: [
      ['refreshToken', 'Session authentication', '30 days', 'Strictly necessary'],
    ],
    rightsTitle: '8. Data subject rights',
    rightsItems: [
      `Access and portability: request a copy of your account and project data via ${LEGAL_CONTACT_EMAIL} (render jobs and rendered files excluded).`,
      'Rectification: update account credentials in profile settings.',
      'Erasure: delete account from profile settings (irreversible).',
      'Complaint: contact your national data protection authority.',
    ],
    securityTitle: '9. Security measures',
    securityItems: [
      'Passwords are hashed with bcrypt.',
      'Tokens use signed HttpOnly cookies.',
      'User files are stored in isolated per-user directories.',
      'Production deployments must use HTTPS.',
    ],
    contactTitle: '10. Contact',
    contactBody: `For privacy questions and formal requests, email ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Политика конфиденциальности',
    intro:
      'Настоящий документ определяет категории персональных данных, цели и правовые основания обработки, сроки хранения и права субъектов данных при использовании Visiomuson.',
    actions: {
      app: 'Вернуться в приложение',
      guide: 'Открыть гайд',
    },
    whoTitle: '1. Оператор персональных данных',
    whoBody:
      `Оператором Visiomuson является ${LEGAL_OPERATOR_NAME}. Контакт по вопросам обработки персональных данных: ${LEGAL_CONTACT_EMAIL}.`,
    collectTitle: '2. Категории обрабатываемых данных',
    collectItems: [
      'Идентификаторы аккаунта: адрес электронной почты и хеш пароля.',
      'Данные проектов: наименования, визуальные настройки и конфигурация слоев.',
      'Пользовательские загрузки: аудиофайлы и изображения в проектах.',
      'Сгенерированные результаты: видеофайлы рендера и миниатюры.',
      'Сессионные данные: cookie `refreshToken` для аутентификации.',
    ],
    purposeTitle: '3. Цели обработки',
    purposeItems: [
      'Регистрация аккаунта, аутентификация и контроль доступа.',
      'Хранение и синхронизация пользовательских проектов.',
      'Обработка загруженных материалов и формирование рендера.',
      'Обеспечение безопасности сервиса и предотвращение злоупотреблений.',
    ],
    basisTitle: '4. Правовые основания',
    basisBody:
      'Обработка осуществляется на основании исполнения договора и законного интереса оператора в части обеспечения безопасности и целостности сервиса.',
    retentionTitle: '5. Сроки хранения',
    retentionHead: ['Категория данных', 'Срок хранения'],
    retentionRows: [
      ['Данные аккаунта', 'До удаления аккаунта'],
      ['Проекты и настройки', 'До удаления пользователем'],
      ['Загруженные материалы', 'До удаления проекта или аккаунта'],
      ['Файлы рендера', 'До 24 часов после завершения'],
      ['cookie refreshToken', 'До 30 дней'],
    ],
    thirdTitle: '6. Сторонние сервисы',
    thirdBody:
      'Google Fonts может запрашиваться через fonts.googleapis.com только при явном выборе Google-шрифта пользователем. Аналитические и рекламные трекеры не применяются.',
    cookiesTitle: '7. Cookie',
    cookiesHead: ['Cookie', 'Назначение', 'Срок', 'Тип'],
    cookiesRows: [
      ['refreshToken', 'Авторизация сессии', '30 дней', 'Технически необходимая'],
    ],
    rightsTitle: '8. Права субъекта данных',
    rightsItems: [
      `Доступ и переносимость: запрос копии данных аккаунта и проектов по адресу ${LEGAL_CONTACT_EMAIL} (без render jobs и файлов рендера).`,
      'Исправление: изменяйте данные аккаунта в настройках профиля.',
      'Удаление: аккаунт можно удалить в профиле (необратимо).',
      'Жалоба: можно обратиться в национальный орган по защите данных.',
    ],
    securityTitle: '9. Меры безопасности',
    securityItems: [
      'Пароли хешируются bcrypt.',
      'Токены передаются в подписанных HttpOnly cookie.',
      'Файлы пользователей хранятся в изолированных директориях.',
      'В продакшене должен использоваться HTTPS.',
    ],
    contactTitle: '10. Контакт',
    contactBody: `По вопросам обработки персональных данных и официальным запросам: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function PrivacyPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/new', label: text.actions.app },
    { to: '/guide', label: text.actions.guide },
  ];
  const sections = [
    { title: text.whoTitle, body: text.whoBody },
    { title: text.collectTitle, list: text.collectItems },
    { title: text.purposeTitle, list: text.purposeItems },
    { title: text.basisTitle, body: text.basisBody },
    {
      title: text.retentionTitle,
      table: {
        head: text.retentionHead,
        rows: text.retentionRows,
      },
    },
    { title: text.thirdTitle, body: text.thirdBody },
    {
      title: text.cookiesTitle,
      table: {
        head: text.cookiesHead,
        rows: text.cookiesRows,
      },
    },
    { title: text.rightsTitle, list: text.rightsItems },
    { title: text.securityTitle, list: text.securityItems },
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
