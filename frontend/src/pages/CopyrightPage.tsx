import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL } from '../config/siteMeta.js';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    title: 'Copyright Policy',
    intro:
      'This policy defines notice-and-takedown procedure, counter-notice workflow, and repeat infringement measures.',
    actions: {
      app: 'Back to app',
      terms: 'Terms of service',
      privacy: 'Privacy policy',
    },
    reportTitle: '1. Infringement notice',
    reportBody:
      `Notices are submitted to ${LEGAL_CONTACT_EMAIL} with sufficient details to identify the protected work and allegedly infringing material.`,
    reportItems: [
      'Rightsholder identification and contact details.',
      'Description of the copyrighted work.',
      'Direct URL or project identifier of disputed material.',
      'Good-faith and authority statement.',
      'Electronic signature of the complainant.',
    ],
    processTitle: '2. Notice review process',
    processItems: [
      'Notice completeness and legal sufficiency are reviewed.',
      'Access to disputed material may be restricted where the claim is plausible.',
      'The uploader is notified and provided with counter-notice option where applicable.',
      'Minimal records of notices are retained for abuse prevention and legal defense.',
    ],
    counterTitle: '3. Counter-notice',
    counterBody:
      `If material was removed in error, a counter-notice may be submitted to ${LEGAL_CONTACT_EMAIL} with explanation and supporting rights information.`,
    repeatTitle: '4. Repeat infringement policy',
    repeatBody:
      'Accounts associated with repeated substantiated copyright violations may be suspended or terminated.',
    goodFaithTitle: '5. Good-faith requirement',
    goodFaithBody:
      'Knowingly false notices or counter-notices may result in legal liability. Submissions must be made in good faith.',
    contactTitle: '6. Contact',
    contactBody: `Copyright notices and counter-notices: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Политика по авторским правам',
    intro:
      'Настоящая политика определяет порядок уведомления о нарушении, процедуру встречного уведомления и меры при повторных нарушениях.',
    actions: {
      app: 'Вернуться в приложение',
      terms: 'Условия использования',
      privacy: 'Политика конфиденциальности',
    },
    reportTitle: '1. Уведомление о нарушении',
    reportBody:
      `Уведомления направляются на ${LEGAL_CONTACT_EMAIL} с данными, достаточными для идентификации объекта права и предположительно нарушающего материала.`,
    reportItems: [
      'Идентификация правообладателя и контактные данные.',
      'Описание объекта авторского права.',
      'Прямая ссылка или идентификатор проекта со спорным материалом.',
      'Заявление о добросовестности и полномочиях.',
      'Электронная подпись заявителя.',
    ],
    processTitle: '2. Рассмотрение уведомления',
    processItems: [
      'Проверяется полнота уведомления и его юридическая достаточность.',
      'При наличии обоснованной претензии доступ к материалу может быть ограничен.',
      'Пользователь-загрузчик уведомляется и получает возможность подать встречное уведомление, если это применимо.',
      'Минимально необходимая история уведомлений хранится для предотвращения злоупотреблений и правовой защиты.',
    ],
    counterTitle: '3. Встречное уведомление',
    counterBody:
      `Если материал удален ошибочно, встречное уведомление может быть направлено на ${LEGAL_CONTACT_EMAIL} с пояснением и подтверждением прав.`,
    repeatTitle: '4. Политика повторных нарушений',
    repeatBody:
      'Аккаунты с повторяющимися подтвержденными нарушениями авторских прав могут быть ограничены или удалены.',
    goodFaithTitle: '5. Требование добросовестности',
    goodFaithBody:
      'Заведомо ложные уведомления и встречные уведомления могут повлечь юридическую ответственность. Обращения должны направляться добросовестно.',
    contactTitle: '6. Контакт',
    contactBody: `Уведомления правообладателей и встречные уведомления: ${LEGAL_CONTACT_EMAIL}.`,
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function CopyrightPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/projects/new', label: text.actions.app },
    { to: '/terms', label: text.actions.terms },
    { to: '/privacy', label: text.actions.privacy },
  ];
  const sections = [
    {
      title: text.reportTitle,
      body: text.reportBody,
      list: text.reportItems,
    },
    { title: text.processTitle, list: text.processItems },
    { title: text.counterTitle, body: text.counterBody },
    { title: text.repeatTitle, body: text.repeatBody },
    { title: text.goodFaithTitle, body: text.goodFaithBody },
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
