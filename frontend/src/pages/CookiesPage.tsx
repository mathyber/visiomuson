import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL } from '../config/siteMeta.js';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'August 30, 2026';
const LAST_UPDATED_RU = '30 августа 2026';

const copy = {
  en: {
    title: 'Cookie Policy',
    intro:
      'This policy defines which cookies are used in Visiomuson, legal grounds for their use, and available user controls.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      rights: 'Data rights',
    },
    whatTitle: '1. Scope',
    whatBody:
      'Only technical cookies required for authentication and session continuity are used at this time.',
    tableTitle: '2. Cookies in use',
    tableHead: ['Cookie', 'Provider', 'Purpose', 'Duration', 'Category'],
    tableRows: [
      ['refreshToken', 'Visiomuson', 'Authenticate and refresh user session', 'Up to 30 days', 'Strictly necessary'],
    ],
    legalTitle: '3. Legal basis',
    legalBody:
      'Strictly necessary authentication cookies are processed under contract performance and legitimate security interests.',
    controlsTitle: '4. User controls',
    controlsItems: [
      'Cookies can be deleted in browser settings at any time.',
      'Logging out invalidates the server-side session.',
      'Disabling necessary cookies may prevent login and account access.',
    ],
    futureTitle: '5. Analytics',
    futureBody:
      'Cloudflare Web Analytics is used to measure aggregate site traffic (page views, referrers, country, device type). It does not set cookies, does not use localStorage, and does not track individual users across websites, so no consent banner is shown for it. If cookie-based analytics or marketing tools are introduced in the future, a consent mechanism will be implemented before activation.',
    contactTitle: '6. Contact',
    contactBody: `Questions about cookies: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Политика cookie',
    intro:
      'Настоящая политика определяет используемые в Visiomuson cookie, правовые основания их обработки и доступные способы управления.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      rights: 'Права субъекта данных',
    },
    whatTitle: '1. Объем применения',
    whatBody:
      'В настоящий момент используются только технические cookie, необходимые для аутентификации и непрерывности сессии.',
    tableTitle: '2. Используемые cookie',
    tableHead: ['Cookie', 'Провайдер', 'Назначение', 'Срок', 'Категория'],
    tableRows: [
      ['refreshToken', 'Visiomuson', 'Авторизация и обновление пользовательской сессии', 'До 30 дней', 'Технически необходимая'],
    ],
    legalTitle: '3. Правовые основания',
    legalBody:
      'Технически необходимые cookie для аутентификации обрабатываются на основании исполнения договора и законного интереса в обеспечении безопасности.',
    controlsTitle: '4. Управление пользователем',
    controlsItems: [
      'Cookie можно удалить в настройках браузера в любое время.',
      'Выход из аккаунта инвалидирует серверную сессию.',
      'Отключение необходимых cookie может сделать вход в аккаунт недоступным.',
    ],
    futureTitle: '5. Аналитика',
    futureBody:
      'Для измерения общей посещаемости сайта (просмотры страниц, источники переходов, страна, тип устройства) используется Cloudflare Web Analytics. Этот инструмент не устанавливает cookie, не использует localStorage и не отслеживает конкретных пользователей между сайтами, поэтому баннер согласия для него не показывается. Если в будущем будут добавлены аналитические или маркетинговые инструменты на основе cookie, до их активации будет внедрен механизм согласия.',
    contactTitle: '6. Контакт',
    contactBody: `Вопросы по cookie: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function CookiesPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/projects/new', label: text.actions.app },
    { to: '/privacy', label: text.actions.privacy },
    { to: '/data-rights', label: text.actions.rights },
  ];
  const sections = [
    { title: text.whatTitle, body: text.whatBody },
    {
      title: text.tableTitle,
      table: {
        head: text.tableHead,
        rows: text.tableRows,
      },
    },
    { title: text.legalTitle, body: text.legalBody },
    { title: text.controlsTitle, list: text.controlsItems },
    { title: text.futureTitle, body: text.futureBody },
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
