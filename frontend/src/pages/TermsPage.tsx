import LegalDocument from '../components/LegalDocument.js';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR_NAME } from '../config/siteMeta.js';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'July 9, 2026';
const LAST_UPDATED_RU = '9 июля 2026';

const copy = {
  en: {
    title: 'Terms of Service',
    intro:
      'These terms govern access to and use of Visiomuson, including account obligations, content rules, and liability limitations.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      copyright: 'Copyright policy',
    },
    sections: [
      {
        title: '1. Operator and acceptance',
        body: `The service is operated by ${LEGAL_OPERATOR_NAME}. By creating an account or using the service, you accept these terms.`,
      },
      {
        title: '2. Eligibility and account',
        body: 'You must provide accurate registration data and keep credentials confidential. You are responsible for activity performed through your account.',
      },
      {
        title: '3. Acceptable use',
        body: 'Use of the service for unlawful activity, malware distribution, infrastructure abuse, or unauthorized access attempts is prohibited.',
      },
      {
        title: '4. User content and license',
        body: 'You retain rights to uploaded content. You grant a limited non-exclusive license to store, process, and render files solely for service operation.',
      },
      {
        title: '5. Copyright compliance',
        body: 'You must have legal rights to uploaded audio and image materials. Infringing content may be removed after a valid rightsholder notice.',
      },
      {
        title: '6. Custom fonts',
        body: 'You may upload font files for use in your own projects ("private fonts") or, if you are an administrator, to the shared library available to all users ("library fonts"). You represent and warrant that you hold all rights necessary to upload and use each font file as contemplated by these terms, and you agree to indemnify the operator against claims arising from a breach of this warranty. Private fonts are not reviewed or curated by the operator and are never shared with other users. Library fonts must be licensed under terms that permit redistribution and use within the service (e.g. SIL Open Font License, Apache License 2.0, Ubuntu Font License, or public domain/CC0).',
      },
      {
        title: '7. Service availability',
        body: 'The service is provided on an as-is and as-available basis. Features may be changed, suspended, or discontinued for maintenance, security, or legal compliance.',
      },
      {
        title: '8. Limitation of liability',
        body: 'To the maximum extent permitted by law, operator liability is limited to direct damages and excludes indirect, incidental, and consequential damages.',
      },
      {
        title: '9. Suspension and termination',
        body: 'Accounts may be suspended or terminated for repeated policy violations, substantiated legal claims, or abusive behavior that threatens service stability.',
      },
      {
        title: '10. Governing law and disputes',
        body: `Applicable law and dispute forum are determined by operator jurisdiction and mandatory consumer protections. Pre-claim contact: ${LEGAL_CONTACT_EMAIL}.`,
      },
      {
        title: '11. Contact',
        body: `Questions regarding these terms: ${LEGAL_CONTACT_EMAIL}.`,
      },
    ],
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    title: 'Условия использования',
    intro:
      'Настоящие условия регулируют доступ к Visiomuson и использование сервиса, включая требования к аккаунту, правила контента и пределы ответственности.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      copyright: 'Авторские права',
    },
    sections: [
      {
        title: '1. Оператор и акцепт условий',
        body: `Оператором сервиса является ${LEGAL_OPERATOR_NAME}. Создание аккаунта или использование сервиса означает принятие настоящих условий.`,
      },
      {
        title: '2. Доступ и аккаунт',
        body: 'Пользователь обязан указывать достоверные данные и обеспечивать конфиденциальность учетных данных. Действия через аккаунт считаются действиями пользователя.',
      },
      {
        title: '3. Допустимое использование',
        body: 'Запрещено использование сервиса для незаконной деятельности, распространения вредоносного ПО, злоупотребления инфраструктурой и несанкционированного доступа к данным.',
      },
      {
        title: '4. Пользовательский контент и лицензия',
        body: 'Права на загруженный контент сохраняются за пользователем. Пользователь предоставляет ограниченную неисключительную лицензию на хранение, обработку и рендер исключительно для работы сервиса.',
      },
      {
        title: '5. Соблюдение авторских прав',
        body: 'Пользователь обязан обладать законными правами на загружаемые аудио- и графические материалы. Контент с нарушением прав может быть удален по обоснованному уведомлению правообладателя.',
      },
      {
        title: '6. Пользовательские шрифты',
        body: 'Вы можете загружать файлы шрифтов для использования в собственных проектах («приватные шрифты») либо, если вы администратор, — в общую библиотеку, доступную всем пользователям («библиотечные шрифты»). Вы заверяете и гарантируете, что обладаете всеми правами, необходимыми для загрузки и использования каждого файла шрифта способом, предусмотренным настоящими условиями, и обязуетесь возместить оператору убытки, возникшие вследствие нарушения этой гарантии. Приватные шрифты не проверяются и не курируются оператором и никогда не передаются другим пользователям. Библиотечные шрифты должны распространяться на условиях, допускающих редистрибуцию и использование в составе сервиса (например, SIL Open Font License, Apache License 2.0, Ubuntu Font License либо public domain/CC0).',
      },
      {
        title: '7. Доступность сервиса',
        body: 'Сервис предоставляется по модели as-is и as-available. Функции могут изменяться, приостанавливаться или прекращаться по причинам обслуживания, безопасности или соблюдения закона.',
      },
      {
        title: '8. Ограничение ответственности',
        body: 'В максимально допустимом законом объеме ответственность оператора ограничивается прямым ущербом и не включает косвенные, случайные и последующие убытки.',
      },
      {
        title: '9. Ограничение доступа и прекращение',
        body: 'Аккаунт может быть ограничен или прекращен при систематических нарушениях правил, подтвержденных юридических претензиях или действиях, создающих риск для стабильности сервиса.',
      },
      {
        title: '10. Применимое право и споры',
        body: `Применимое право и подсудность определяются юрисдикцией оператора и императивными нормами защиты потребителей. Контакт до предъявления претензии: ${LEGAL_CONTACT_EMAIL}.`,
      },
      {
        title: '11. Контакт',
        body: `Вопросы по условиям использования: ${LEGAL_CONTACT_EMAIL}.`,
      },
    ],
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function TermsPage() {
  const { lang } = useT();
  const text = copy[lang];
  const actions = [
    { to: '/projects/new', label: text.actions.app },
    { to: '/privacy', label: text.actions.privacy },
    { to: '/copyright', label: text.actions.copyright },
  ];

  return (
    <LegalDocument
      actions={actions}
      intro={text.intro}
      sections={text.sections}
      title={text.title}
      updated={text.updated}
    />
  );
}
