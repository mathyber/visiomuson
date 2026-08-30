import { translate, type Lang } from '../i18n/index.js';

/**
 * Pure text content, no hooks/browser APIs — also rendered outside React by
 * scripts/prerenderLanding.mts (via react-dom/server) to bake real HTML into
 * dist/index.html / dist/ru.html for crawlers that don't execute JS.
 */
export default function LandingAbout({ lang }: { lang: Lang }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(lang, key);
  const guideShot = (path: string) => `/screenshots/guide/${lang}/${path}`;

  return (
    <section className="hl-about">
      <div className="hl-about-row">
        <div className="hl-about-block">
          <h2>{t('landingAboutWhatTitle')}</h2>
          <p>{t('landingAboutWhatBody')}</p>
        </div>
        <img className="hl-about-media" src={guideShot('project/project.png')} alt={t('landingAboutWhatImageAlt')} loading="lazy" />
      </div>

      <div className="hl-about-row">
        <div className="hl-about-block">
          <h2>{t('landingAboutHowTitle')}</h2>
          <ol className="hl-about-list hl-about-list--steps">
            <li>{t('landingAboutStep1')}</li>
            <li>{t('landingAboutStep2')}</li>
            <li>{t('landingAboutStep3')}</li>
            <li>{t('landingAboutStep4')}</li>
          </ol>
        </div>
        <img className="hl-about-media" src={guideShot('layers/add-visual-picker.png')} alt={t('landingAboutHowImageAlt')} loading="lazy" />
      </div>

      <div className="hl-about-row">
        <div className="hl-about-block">
          <h2>{t('landingAboutFeaturesTitle')}</h2>
          <ul className="hl-about-list hl-about-list--features">
            <li>{t('landingAboutFeature1')}</li>
            <li>{t('landingAboutFeature2')}</li>
            <li>{t('landingAboutFeature3')}</li>
            <li>{t('landingAboutFeature4')}</li>
            <li>{t('landingAboutFeature5')}</li>
            <li>{t('landingAboutFeature6')}</li>
          </ul>
        </div>
        <img className="hl-about-media" src={guideShot('dashboard/projects.png')} alt={t('landingAboutFeaturesImageAlt')} loading="lazy" />
      </div>
    </section>
  );
}
