import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { isLang, useT } from '../i18n/index.js';
import { useTopBarSlot } from '../components/TopBarSlotContext.js';
import Logo from '../components/Logo';
import { aboutGuideCopy } from './GuidePage.js';
import { SITE_VERSION } from '../config/siteMeta.js';
import { api, type ProjectSummary } from '../api/client.js';

const CURRENT_YEAR = new Date().getFullYear();

/** px/sec — slow, ambient drift rather than an attention-grabbing scroll. */
const AUTOSCROLL_SPEED = 32;

const PREVIEW_CARD_HEIGHT = 135;
/** Clamp extreme aspect ratios so a single card can't dominate or vanish from the strip. */
const PREVIEW_CARD_MIN_WIDTH = 80;
const PREVIEW_CARD_MAX_WIDTH = 340;

function previewCardWidth(aspectRatio: string | undefined): number {
  const parts = (aspectRatio ?? '16:9').split(':').map(Number);
  const ratio = parts.length === 2 && parts.every((n) => Number.isFinite(n) && n > 0)
    ? parts[0]! / parts[1]!
    : 16 / 9;
  return Math.round(Math.min(PREVIEW_CARD_MAX_WIDTH, Math.max(PREVIEW_CARD_MIN_WIDTH, PREVIEW_CARD_HEIGHT * ratio)));
}

function LandingPreviewStrip() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [centerKey, setCenterKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const preloadedKeysRef = useRef<Set<string>>(new Set());
  const hoverTimeoutRef = useRef<number>(0);

  useEffect(() => () => window.clearTimeout(hoverTimeoutRef.current), []);

  useEffect(() => {
    let cancelled = false;
    api.demoProjects.list()
      .then((items) => {
        if (cancelled) return;
        setProjects(items.filter((p) => p.previewClipUrl));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Auto-scroll never stops (not even on hover). Driven by a CSS transform rather than
  // native scrollLeft: with few/narrow cards the viewport can be wider than half the
  // (duplicated) content, so the browser's own scroll-position clamping kicks in before
  // our wrap-at-the-halfway-point logic ever gets a chance to run — the strip then just
  // sits stuck at its native max scroll instead of looping. A transform has no such
  // browser-imposed bound, so the wrap is entirely under our control.
  useEffect(() => {
    const track = trackRef.current;
    const inner = innerRef.current;
    if (!track || !inner || projects.length === 0) return;
    let rafId = 0;
    let lastTs = 0;
    let offset = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dtSec = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      const half = inner.scrollWidth / 2;
      offset += AUTOSCROLL_SPEED * dtSec;
      if (half > 0 && offset >= half) offset -= half;
      inner.style.transform = `translateX(${-offset}px)`;

      const trackRect = track.getBoundingClientRect();
      const centerX = trackRect.left + trackRect.width / 2;
      let closestKey: string | null = null;
      let closestDist = Infinity;
      for (const el of inner.querySelectorAll<HTMLElement>('[data-card-key]')) {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(r.left + r.width / 2 - centerX);
        if (dist < closestDist) {
          closestDist = dist;
          closestKey = el.dataset.cardKey ?? null;
        }
      }
      setCenterKey((prev) => (prev === closestKey ? prev : closestKey));

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [projects]);

  const cards = projects.length > 0 ? [...projects, ...projects] : [];
  const activeKey = hoveredKey ?? centerKey;
  // The card right after the active one in scroll order — the only one worth buffering
  // ahead of time. Everything else stays at preload="none" until its turn comes, so we
  // never download more than ~2 clips at once.
  const nextKey = (() => {
    if (!activeKey || cards.length === 0) return null;
    const idx = Number(activeKey.split(':').pop());
    if (!Number.isFinite(idx)) return null;
    const nextIdx = (idx + 1) % cards.length;
    const nextCard = cards[nextIdx];
    return nextCard ? `${nextCard.id}:${nextIdx}` : null;
  })();

  // Every card keeps its own <video poster=…> mounted permanently (never unmounted/
  // remounted when it becomes active) — only play()/pause() toggles here, which is what
  // avoids the black-frame flash: the poster covers the gap until data is ready, and by
  // the time a card becomes active its video has usually already been buffering as
  // "next" for a while. `.load()` is only ever called on the *next* card, never the
  // active one — calling it on a currently-playing video would abort playback.
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    for (const el of inner.querySelectorAll<HTMLVideoElement>('video[data-video-key]')) {
      const key = el.dataset.videoKey ?? '';
      if (key === activeKey) {
        if (el.paused) el.play().catch(() => {});
      } else if (!el.paused) {
        el.pause();
      }
      if (key === nextKey && !preloadedKeysRef.current.has(key)) {
        preloadedKeysRef.current.add(key);
        el.preload = 'auto';
        el.load();
      }
    }
  }, [activeKey, nextKey]);

  if (projects.length === 0) return null;

  return (
    <section className="hl-preview-strip" aria-hidden="true">
      <div className="hl-preview-track" ref={trackRef}>
        <div className="hl-preview-track-inner" ref={innerRef}>
          {cards.map((project, i) => {
            const cardKey = `${project.id}:${i}`;
            const active = cardKey === activeKey;
            return (
              <Link
                key={cardKey}
                to={`/demo-projects/${project.id}`}
                className={`hl-preview-card${active ? ' hl-preview-card--active' : ''}`}
                data-card-key={cardKey}
                style={{ width: previewCardWidth(project.aspectRatio) }}
                onMouseEnter={() => {
                  window.clearTimeout(hoverTimeoutRef.current);
                  hoverTimeoutRef.current = window.setTimeout(() => setHoveredKey(cardKey), 120);
                }}
                onMouseLeave={() => {
                  window.clearTimeout(hoverTimeoutRef.current);
                  setHoveredKey((prev) => (prev === cardKey ? null : prev));
                }}
                tabIndex={-1}
              >
                <video
                  className="hl-preview-media"
                  data-video-key={cardKey}
                  src={project.previewClipUrl}
                  poster={project.thumbnailUrl}
                  muted
                  loop
                  playsInline
                  preload="none"
                />
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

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
      <LandingPreviewStrip />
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
