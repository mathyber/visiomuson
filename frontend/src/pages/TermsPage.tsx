import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Terms of service',
    title: 'Terms for using Visiomuson',
    intro:
      'These terms describe what is allowed in the product and who is responsible for uploaded content.',
    actions: {
      app: 'Back to app',
      privacy: 'Privacy policy',
      copyright: 'Copyright policy',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Replace [OPERATOR NAME] and [CONTACT EMAIL], then validate this page with a lawyer for your target jurisdictions.',
    sections: [
      {
        title: '1. Operator and acceptance',
        body: 'The service is operated by [OPERATOR NAME]. By creating an account or using the service, you accept these terms.',
      },
      {
        title: '2. Eligibility and account',
        body: 'You must provide accurate account data and keep credentials confidential. You are responsible for all activity under your account.',
      },
      {
        title: '3. Acceptable use',
        body: 'Do not use the service for unlawful activity, malware distribution, abuse of infrastructure, or attempts to access data of other users.',
      },
      {
        title: '4. User content and rights',
        body: 'You retain rights to your uploads. You grant us a limited license to store, process, and render your files only to provide the service.',
      },
      {
        title: '5. Copyright and prohibited uploads',
        body: 'You must have legal rights for uploaded audio/images. Uploading infringing content is prohibited. We may remove content after valid rightsholder notice.',
      },
      {
        title: '6. Service availability',
        body: 'Service is provided on an as-is and as-available basis. We may change, suspend, or stop features for maintenance, security, or legal reasons.',
      },
      {
        title: '7. Limitation of liability',
        body: 'To the maximum extent permitted by law, operator liability is limited to direct damages and excludes indirect, incidental, and consequential damages.',
      },
      {
        title: '8. Account suspension and termination',
        body: 'We may suspend or terminate accounts for repeated policy violations, legal claims, or abuse that threatens service stability.',
      },
      {
        title: '9. Governing law and disputes',
        body: 'Applicable law and forum depend on operator jurisdiction and mandatory consumer protections. Contact [CONTACT EMAIL] before formal claims.',
      },
    ],
    contactTitle: '10. Contact',
    contactBody: 'Questions about these terms: [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Пользовательское соглашение',
    title: 'Условия использования Visiomuson',
    intro:
      'Эти условия описывают правила использования сервиса и распределение ответственности за загружаемый контент.',
    actions: {
      app: 'Вернуться в приложение',
      privacy: 'Политика конфиденциальности',
      copyright: 'Правообладателям',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Замените [OPERATOR NAME] и [CONTACT EMAIL], затем проверьте текст с юристом под целевые юрисдикции.',
    sections: [
      {
        title: '1. Оператор и принятие условий',
        body: 'Сервис управляется [OPERATOR NAME]. Создавая аккаунт или используя сервис, вы принимаете эти условия.',
      },
      {
        title: '2. Доступ и аккаунт',
        body: 'Вы обязаны указывать корректные данные и хранить пароль в тайне. Вы отвечаете за действия, совершённые через ваш аккаунт.',
      },
      {
        title: '3. Допустимое использование',
        body: 'Запрещено использовать сервис для незаконной деятельности, распространения вредоносного ПО, abuse инфраструктуры и попыток доступа к данным других пользователей.',
      },
      {
        title: '4. Пользовательский контент и права',
        body: 'Права на загруженный контент остаются у вас. Вы предоставляете нам ограниченную лицензию на хранение, обработку и рендер только для работы сервиса.',
      },
      {
        title: '5. Авторские права и запрещённый контент',
        body: 'Вы должны обладать правами на загружаемые аудио/изображения. Публикация контента с нарушением прав запрещена. По обоснованной жалобе правообладателя контент может быть удалён.',
      },
      {
        title: '6. Доступность сервиса',
        body: 'Сервис предоставляется по модели as-is и as-available. Мы можем изменять, приостанавливать или прекращать функции по причинам безопасности, обслуживания или требований закона.',
      },
      {
        title: '7. Ограничение ответственности',
        body: 'В пределах, допустимых законом, ответственность оператора ограничивается прямым ущербом и не включает косвенные и последующие убытки.',
      },
      {
        title: '8. Блокировка и удаление аккаунта',
        body: 'Мы можем ограничить или прекратить доступ при систематических нарушениях правил, юридических претензиях или действиях, угрожающих стабильности сервиса.',
      },
      {
        title: '9. Применимое право и споры',
        body: 'Применимое право и порядок разрешения споров зависят от юрисдикции оператора и императивных норм защиты потребителей. Для претензий пишите на [CONTACT EMAIL].',
      },
    ],
    contactTitle: '10. Контакты',
    contactBody: 'Вопросы по условиям использования: [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function TermsPage() {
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
            <Link to="/copyright" className="privacy-btn">{text.actions.copyright}</Link>
          </div>
        </section>

        <section className="privacy-warning">
          <h2>{text.warningTitle}</h2>
          <p>{text.warningBody}</p>
        </section>

        {text.sections.map((section) => (
          <section key={section.title} className="privacy-block">
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </section>
        ))}

        <section className="privacy-block">
          <h2>{text.contactTitle}</h2>
          <p>{text.contactBody}</p>
          <p className="privacy-updated">{text.updated}</p>
        </section>
      </div>
    </main>
  );
}
