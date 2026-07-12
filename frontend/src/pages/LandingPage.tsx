import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { isLang, useT } from '../i18n/index.js';
import { useTopBarSlot } from '../components/TopBarSlotContext.js';
import Logo from '../components/Logo';
import { aboutGuideCopy } from './GuidePage.js';
import { SITE_VERSION } from '../config/siteMeta.js';

const CURRENT_YEAR = new Date().getFullYear();

export default function LandingPage() {
  const { t, lang, setLang } = useT();
  const { openAuthModal } = useTopBarSlot();

  const bgVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = bgVideoRef.current;
    if (!video) return;
    const handleVisibility = () => {
      if (document.hidden) video.pause();
      else video.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const aboutText = aboutGuideCopy[lang];
  const legalTitle = t('landingLegalTitle');
  const legalLinks = [
    { to: '/privacy', label: t('legalPrivacyPolicy') },
    { to: '/terms', label: t('legalTermsOfService') },
    { to: '/cookies', label: t('legalCookiePolicy') },
    { to: '/data-rights', label: t('legalDataRights') },
    { to: '/security', label: t('legalSecurity') },
    { to: '/copyright', label: t('legalCopyright') },
  ];

  return (
    <div className="hl-root">
      <div className="hl-hero">
        <div className="hl-hero-bg">
          <video
            ref={bgVideoRef}
            className="hl-bg-video"
            autoPlay
            loop
            muted
            playsInline
            aria-hidden
          >
            <source src="/landing-bg.webm" type="video/webm" />
            <source src="/landing-bg.mp4" type="video/mp4" />
          </video>
          <div className="hl-ambient" aria-hidden />
          <div className="hl-glow hl-glow--a" aria-hidden />
          <div className="hl-glow hl-glow--b" aria-hidden />
        </div>

        <header className="hl-top">
          <div className="hl-lang" role="group" aria-label="Language">
            {(['en', 'ru'] as const).map((code) => (
              <button
                key={code}
                type="button"
                className={`hl-lang-btn${lang === code ? ' hl-lang-btn--on' : ''}`}
                onClick={() => {
                  if (isLang(code)) setLang(code);
                }}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="hl-top-auth">
            <button type="button" className="hl-btn hl-btn--solid" onClick={() => openAuthModal('register')}>
              {t('landingV2Register')}
            </button>
            <button type="button" className="hl-btn hl-btn--outline" onClick={() => openAuthModal('login')}>
              {t('landingV2Login')}
            </button>
          </div>
        </header>

        <main className="hl-main">
          <div className="hl-logo-ring" aria-hidden />
          <div className="hl-logo">
            <Logo className='hl-wordmark' />
          </div>

          <h1 className="hl-tagline">{t('landingV2Tagline')}</h1>

          <div className="hl-row hl-row--secondary">
            <div className="hl-cta-group">
              <div className="hl-cta-copy">
                <p className="hl-cta-text">{t('landingV2CtaText')}</p>
                <Link to="/demo-projects" className="hl-text-link hl-cta-link">
                  {t('landingV2DemoProjects')}
                  <span className="hl-chevron" aria-hidden />
                </Link>
              </div>
              <Link to="/projects/new" className="hl-btn hl-btn--solid hl-cta-btn">
                {t('landingV2NewProject')}
              </Link>
            </div>
          </div>
        </main>
      </div>

      <footer className="hl-footer">
        <span className="hl-footer-label">{legalTitle}</span>
        <nav className="hl-footer-nav" aria-label={legalTitle}>
          {legalLinks.map((item) => (
            <Link key={item.to} to={item.to} className="hl-footer-link">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="guide-about-main">
          <p>{SITE_VERSION}</p>
          <p>{aboutText.lead}</p>
        </div>

        <div className="guide-about-footer">
          <img className="guide-about-mini-logo" src="/miniLogo.svg" alt="Visiomuson" loading="eager" decoding="async" />
          <div>© {CURRENT_YEAR} Visiomuson</div>
        </div>
      </footer>
    </div>
  );
}
