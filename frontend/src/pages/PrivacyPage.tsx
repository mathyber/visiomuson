import { useT } from '../i18n/index.js';
import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR_NAME } from '../config/siteMeta.js';

const LAST_UPDATED = 'August 30, 2026';
const LAST_UPDATED_RU = '30 августа 2026';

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
      'User uploads: audio files, images, and font files attached to projects or accounts.',
      'AI effect prompts: text descriptions, optional reference images, and the resulting generated code, when using the AI effect generation feature.',
      'Session data: authentication cookie `refreshToken`.',
    ],
    purposeTitle: '3. Purposes of processing',
    purposeItems: [
      'Account registration, authentication, and access control.',
      'Storage and synchronization of user projects.',
      'Processing uploaded media for project editing.',
      'Generating and moderating AI-created visual effects from user prompts.',
      'Service security, incident response, and abuse prevention.',
    ],
    basisTitle: '4. Legal basis',
    basisBody:
      'Processing is based on contract performance and legitimate interests related to service security and integrity, including aggregate, non-identifying traffic analytics.',
    retentionTitle: '5. Retention periods',
    retentionHead: ['Data category', 'Retention'],
    retentionRows: [
      ['Account data', 'Until account deletion'],
      ['Projects and settings', 'Until user deletion'],
      ['Uploaded media', 'Until project or account deletion'],
      ['Private uploaded fonts', 'Until deleted by the user or until account deletion; never shared with other users'],
      ['AI effect generation records (prompt, generated code, moderation outcome)', 'Until deleted by an administrator'],
      ['Saved AI effects (personal library)', 'Until deleted by the user or until account deletion'],
      ['refreshToken cookie', 'Up to 30 days'],
    ],
    thirdTitle: '6. Third-party services',
    thirdBody:
      'Google Fonts may be requested from fonts.googleapis.com only when a Google font is explicitly selected by the user. Cloudflare Turnstile is used on the registration and feedback forms to detect automated abuse; this sends the submitted token and your IP address to Cloudflare, Inc. (USA, certified under the EU-US Data Privacy Framework) for verification. When using the AI effect generation feature, the submitted prompt and any attached reference image are sent to OpenAI, L.L.C. (USA) to generate and moderate the effect; this is only triggered by the user\'s own request to generate or fix an effect. Cloudflare Web Analytics is used to measure aggregate site traffic; it does not set cookies or persistent identifiers and does not track individual users. No advertising trackers are used.',
    cookiesTitle: '7. Cookies',
    cookiesHead: ['Cookie', 'Purpose', 'Duration', 'Type'],
    cookiesRows: [
      ['refreshToken', 'Session authentication', '30 days', 'Strictly necessary'],
      ['Cloudflare Turnstile', 'Anti-bot / fraud detection on the registration and feedback forms', 'Session', 'Strictly necessary'],
    ],
    rightsTitle: '8. Data subject rights',
    rightsItems: [
      `Access and portability: request a copy of your account and project data via ${LEGAL_CONTACT_EMAIL}.`,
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
      'Пользовательские загрузки: аудиофайлы, изображения и файлы шрифтов в проектах или аккаунте.',
      'Запросы к ИИ-эффектам: текстовые описания, опциональные референс-изображения и итоговый сгенерированный код при использовании функции генерации ИИ-эффектов.',
      'Сессионные данные: cookie `refreshToken` для аутентификации.',
    ],
    purposeTitle: '3. Цели обработки',
    purposeItems: [
      'Регистрация аккаунта, аутентификация и контроль доступа.',
      'Хранение и синхронизация пользовательских проектов.',
      'Обработка загруженных материалов для редактирования проектов.',
      'Генерация и модерация создаваемых ИИ визуальных эффектов по запросам пользователей.',
      'Обеспечение безопасности сервиса и предотвращение злоупотреблений.',
    ],
    basisTitle: '4. Правовые основания',
    basisBody:
      'Обработка осуществляется на основании исполнения договора и законного интереса оператора в части обеспечения безопасности и целостности сервиса, включая агрегированную обезличенную аналитику посещаемости.',
    retentionTitle: '5. Сроки хранения',
    retentionHead: ['Категория данных', 'Срок хранения'],
    retentionRows: [
      ['Данные аккаунта', 'До удаления аккаунта'],
      ['Проекты и настройки', 'До удаления пользователем'],
      ['Загруженные материалы', 'До удаления проекта или аккаунта'],
      ['Приватные загруженные шрифты', 'До удаления пользователем или до удаления аккаунта; не передаются другим пользователям'],
      ['Записи о генерации ИИ-эффектов (запрос, сгенерированный код, результат модерации)', 'До удаления администратором'],
      ['Сохраненные ИИ-эффекты (личная библиотека)', 'До удаления пользователем или до удаления аккаунта'],
      ['cookie refreshToken', 'До 30 дней'],
    ],
    thirdTitle: '6. Сторонние сервисы',
    thirdBody:
      'Google Fonts может запрашиваться через fonts.googleapis.com только при явном выборе Google-шрифта пользователем. Для защиты форм регистрации и обратной связи от автоматических запросов используется Cloudflare Turnstile: токен и IP-адрес передаются Cloudflare, Inc. (США, сертифицирована по EU-US Data Privacy Framework) для проверки. При использовании функции генерации ИИ-эффектов отправленный запрос и прикрепленное референс-изображение (если есть) передаются OpenAI, L.L.C. (США) для генерации и модерации эффекта; это происходит только по собственному запросу пользователя на генерацию или исправление эффекта. Для измерения общей посещаемости сайта используется Cloudflare Web Analytics: этот инструмент не устанавливает cookie или постоянные идентификаторы и не отслеживает конкретных пользователей. Рекламные трекеры не применяются.',
    cookiesTitle: '7. Cookie',
    cookiesHead: ['Cookie', 'Назначение', 'Срок', 'Тип'],
    cookiesRows: [
      ['refreshToken', 'Авторизация сессии', '30 дней', 'Технически необходимая'],
      ['Cloudflare Turnstile', 'Защита форм регистрации и обратной связи от автоматических запросов', 'Сессия', 'Технически необходимая'],
    ],
    rightsTitle: '8. Права субъекта данных',
    rightsItems: [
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
    { to: '/projects/new', label: text.actions.app },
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
