import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL } from '../config/siteMeta.js';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    title: 'Data Subject Rights',
    intro:
      'This page describes available personal data rights, request procedures, response timelines, and complaint channels.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      cookies: 'Cookie policy',
    },
    rightsTitle: '1. Available rights',
    rightsHead: ['Right', 'Scope', 'Request method'],
    rightsRows: [
      ['Access', 'Confirmation and copy of personal data', `Email ${LEGAL_CONTACT_EMAIL}`],
      ['Rectification', 'Correction of inaccurate personal data', 'Profile settings or email request'],
      ['Erasure', 'Deletion of account and associated data', 'Account deletion flow or email request'],
      ['Portability', 'Structured export of core personal data (render jobs and rendered files excluded)', 'Profile export or email request'],
      ['Objection/restriction', 'Restriction of specific processing scenarios', `Email ${LEGAL_CONTACT_EMAIL}`],
    ],
    verifyTitle: '2. Identity verification',
    verifyBody:
      'Before processing sensitive requests, additional account verification may be required to prevent unauthorized disclosure.',
    timingTitle: '3. Response timelines',
    timingItems: [
      'GDPR requests: typically within 30 calendar days.',
      '152-FZ requests: typically within 30 calendar days.',
      'Where legally permitted, complex requests may be extended with prior notice.',
    ],
    denyTitle: '4. Grounds for refusal',
    denyItems: [
      'Identity of the requester cannot be verified.',
      'The request is repetitive or manifestly unfounded.',
      'Mandatory retention obligations require temporary preservation of data.',
    ],
    appealTitle: '5. Complaint and escalation',
    appealBody:
      'If you disagree with the result of request handling, you may file a complaint with the competent data protection authority.',
    contactTitle: '6. Contact',
    contactBody: `Personal data requests: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Права субъекта данных',
    intro:
      'На этой странице описаны доступные права по персональным данным, порядок подачи запросов, сроки ответа и порядок обжалования.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      cookies: 'Политика cookie',
    },
    rightsTitle: '1. Доступные права',
    rightsHead: ['Право', 'Содержание', 'Способ запроса'],
    rightsRows: [
      ['Доступ', 'Подтверждение обработки и копия персональных данных', `Email ${LEGAL_CONTACT_EMAIL}`],
      ['Исправление', 'Корректировка неточных персональных данных', 'Настройки профиля или запрос по email'],
      ['Удаление', 'Удаление аккаунта и связанных данных', 'Функция удаления аккаунта или запрос по email'],
      ['Переносимость', 'Структурированный экспорт основных данных (без render jobs и файлов рендера)', 'Экспорт в профиле или запрос по email'],
      ['Возражение/ограничение', 'Ограничение отдельных сценариев обработки', `Email ${LEGAL_CONTACT_EMAIL}`],
    ],
    verifyTitle: '2. Подтверждение личности',
    verifyBody:
      'Перед обработкой чувствительных запросов может потребоваться дополнительная верификация аккаунта для предотвращения несанкционированного доступа.',
    timingTitle: '3. Сроки ответа',
    timingItems: [
      'Запросы по GDPR: обычно до 30 календарных дней.',
      'Запросы по 152-ФЗ: обычно до 30 календарных дней.',
      'В сложных случаях срок может быть продлен в пределах закона с предварительным уведомлением.',
    ],
    denyTitle: '4. Основания для отказа',
    denyItems: [
      'Невозможно подтвердить личность заявителя.',
      'Запрос носит повторяющийся или явно необоснованный характер.',
      'Обязательные сроки хранения требуют временного сохранения данных.',
    ],
    appealTitle: '5. Жалоба и эскалация',
    appealBody:
      'Если вы не согласны с результатом обработки запроса, вы вправе обратиться с жалобой в уполномоченный орган по защите данных.',
    contactTitle: '6. Контакт',
    contactBody: `Запросы по персональным данным: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function DataRightsPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/new', label: text.actions.app },
    { to: '/privacy', label: text.actions.privacy },
    { to: '/cookies', label: text.actions.cookies },
  ];
  const sections = [
    {
      title: text.rightsTitle,
      table: {
        head: text.rightsHead,
        rows: text.rightsRows,
      },
    },
    { title: text.verifyTitle, body: text.verifyBody },
    { title: text.timingTitle, list: text.timingItems },
    { title: text.denyTitle, list: text.denyItems },
    { title: text.appealTitle, body: text.appealBody },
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
