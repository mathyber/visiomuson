import { Link } from 'react-router-dom';
import { useT } from '../i18n/index.js';

const LAST_UPDATED = 'April 7, 2026';
const LAST_UPDATED_RU = '7 апреля 2026';

const copy = {
  en: {
    badge: 'Copyright policy',
    title: 'Notice and takedown process',
    intro:
      'This policy describes how rightsholders can report infringing content and how users can respond.',
    actions: {
      app: 'Back to app',
      terms: 'Terms of service',
      privacy: 'Privacy policy',
    },
    warningTitle: 'Before production launch',
    warningBody:
      'Replace [CONTACT EMAIL] and, for US DMCA compliance, add registered DMCA agent details if required.',
    reportTitle: '1. How to report infringement',
    reportBody:
      'Send a notice to [CONTACT EMAIL] with enough detail to identify the work and the allegedly infringing material.',
    reportItems: [
      'Rightsholder identity and contact details.',
      'Description of copyrighted work.',
      'Direct URL or project identifier of disputed content.',
      'Good-faith statement and authority statement.',
      'Electronic signature of complainant.',
    ],
    processTitle: '2. What we do after notice',
    processItems: [
      'Review notice for completeness and legal validity.',
      'Temporarily disable or remove disputed material when claim is plausible.',
      'Notify uploader and provide counter-notice option where applicable.',
      'Keep minimal records of notices for abuse prevention and legal defense.',
    ],
    counterTitle: '3. Counter-notice',
    counterBody:
      'If your content was removed by mistake, send a counter-notice to [CONTACT EMAIL] with explanation and supporting rights information.',
    repeatTitle: '4. Repeat infringement',
    repeatBody:
      'Accounts with repeated, substantiated copyright violations may be suspended or terminated.',
    goodFaithTitle: '5. Bad-faith notices',
    goodFaithBody:
      'Knowingly false notices or counter-notices may create legal liability. Submit claims only in good faith.',
    contactTitle: '6. Contact',
    contactBody: 'Copyright notices and counter-notices: [CONTACT EMAIL].',
    updated: `Last updated: ${LAST_UPDATED}`,
  },
  ru: {
    badge: 'Политика по авторским правам',
    title: 'Порядок уведомлений и удаления контента',
    intro:
      'Этот документ описывает, как правообладатели могут сообщить о нарушении и как пользователь может оспорить удаление.',
    actions: {
      app: 'Вернуться в приложение',
      terms: 'Пользовательское соглашение',
      privacy: 'Политика конфиденциальности',
    },
    warningTitle: 'Перед запуском в прод',
    warningBody:
      'Замените [CONTACT EMAIL] и при необходимости укажите данные зарегистрированного DMCA-агента.',
    reportTitle: '1. Как подать уведомление о нарушении',
    reportBody:
      'Отправьте уведомление на [CONTACT EMAIL] с данными, достаточными для идентификации произведения и спорного контента.',
    reportItems: [
      'Данные правообладателя и контакт для обратной связи.',
      'Описание объекта авторского права.',
      'Прямая ссылка или идентификатор проекта со спорным материалом.',
      'Заявление о добросовестности и полномочиях заявителя.',
      'Электронная подпись заявителя.',
    ],
    processTitle: '2. Что происходит после уведомления',
    processItems: [
      'Проверяем полноту и формальную корректность уведомления.',
      'При обоснованной претензии временно ограничиваем доступ или удаляем спорный материал.',
      'Уведомляем пользователя и даём возможность направить встречное уведомление (где применимо).',
      'Храним минимально необходимую историю обращений для предотвращения злоупотреблений и правовой защиты.',
    ],
    counterTitle: '3. Встречное уведомление',
    counterBody:
      'Если контент удалён по ошибке, отправьте встречное уведомление на [CONTACT EMAIL] с пояснением и подтверждением прав.',
    repeatTitle: '4. Повторные нарушения',
    repeatBody:
      'Аккаунты с систематическими подтверждёнными нарушениями авторских прав могут быть заблокированы или удалены.',
    goodFaithTitle: '5. Недобросовестные жалобы',
    goodFaithBody:
      'Заведомо ложные уведомления и встречные уведомления могут повлечь юридическую ответственность. Подавайте обращения только добросовестно.',
    contactTitle: '6. Контакты',
    contactBody: 'Уведомления правообладателей и встречные уведомления: [CONTACT EMAIL].',
    updated: `Последнее обновление: ${LAST_UPDATED_RU}`,
  },
} as const;

export default function CopyrightPage() {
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
            <Link to="/terms" className="privacy-btn">{text.actions.terms}</Link>
            <Link to="/privacy" className="privacy-btn">{text.actions.privacy}</Link>
          </div>
        </section>

        <section className="privacy-warning">
          <h2>{text.warningTitle}</h2>
          <p>{text.warningBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.reportTitle}</h2>
          <p>{text.reportBody}</p>
          <ul>
            {text.reportItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.processTitle}</h2>
          <ul>
            {text.processItems.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>

        <section className="privacy-block">
          <h2>{text.counterTitle}</h2>
          <p>{text.counterBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.repeatTitle}</h2>
          <p>{text.repeatBody}</p>
        </section>

        <section className="privacy-block">
          <h2>{text.goodFaithTitle}</h2>
          <p>{text.goodFaithBody}</p>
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
