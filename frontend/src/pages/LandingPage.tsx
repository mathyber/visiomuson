import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { isLang, useT } from '../i18n/index.js';
import { useTopBarSlot } from '../components/TopBarSlotContext.js';
import Logo from '../components/Logo';
import LandingAbout from '../components/LandingAbout.js';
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
/** Start appending a new card once the tail gets this close to the visible edge. */
const APPEND_BUFFER_PX = 600;
/** Extra slack before pruning an off-screen-left card, so it's unambiguously gone. */
const PRUNE_MARGIN_PX = 50;

function previewCardWidth(aspectRatio: string | undefined): number {
  const parts = (aspectRatio ?? '16:9').split(':').map(Number);
  const ratio = parts.length === 2 && parts.every((n) => Number.isFinite(n) && n > 0)
    ? parts[0]! / parts[1]!
    : 16 / 9;
  return Math.round(Math.min(PREVIEW_CARD_MAX_WIDTH, Math.max(PREVIEW_CARD_MIN_WIDTH, PREVIEW_CARD_HEIGHT * ratio)));
}

interface StripCard {
  seq: number;
  project: ProjectSummary;
}

function LandingPreviewStrip() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [cards, setCards] = useState<StripCard[]>([]);
  const [centerSeq, setCenterSeq] = useState<number | null>(null);
  const [hoveredSeq, setHoveredSeq] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const prefetchedUrlsRef = useRef<Set<string>>(new Set());
  const hoverTimeoutRef = useRef<number>(0);
  // The running scroll distance — never wraps. There's no periodic "reset to 0" to keep
  // pixel-perfect (which is exactly what caused the wrap-time blink before): the strip just
  // keeps advancing forever, gaining fresh cards at the tail and shedding stale ones at the
  // head, so there's nothing to line up seamlessly in the first place.
  const offsetRef = useRef(0);
  const nextSeqRef = useRef(0);
  const nextProjectIdxRef = useRef(0);
  // Identity + pre-removal screen position of the card that's about to become the new first
  // card, captured right before a front-prune. The layout effect below re-measures that same
  // card by seq once the removal has actually landed in the DOM, and compensates offsetRef by
  // whatever it *actually* moved — measured, not computed from a width+gap formula, so it
  // can't drift out of sync with however the browser really laid things out (subpixel
  // rounding, zoom, etc.).
  const pendingPruneAnchorSeqRef = useRef<number | null>(null);
  const pendingPruneAnchorLeftRef = useRef(0);

  useEffect(() => () => window.clearTimeout(hoverTimeoutRef.current), []);

  useEffect(() => {
    let cancelled = false;
    api.demoProjects.list()
      .then((items) => {
        if (cancelled) return;
        const withClips = items.filter((p) => p.previewClipUrl);
        setProjects(withClips);
        if (withClips.length === 0) return;
        const seedCount = Math.max(withClips.length * 2, 12);
        const seed: StripCard[] = [];
        for (let i = 0; i < seedCount; i++) {
          seed.push({ seq: nextSeqRef.current++, project: withClips[i % withClips.length]! });
        }
        nextProjectIdxRef.current = seedCount % withClips.length;
        setCards(seed);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Runs synchronously right after a prune's DOM removal commits, but before the browser
  // paints — the only timing that lets us compensate offsetRef in the exact same frame the
  // card actually disappears. Doing this compensation inside the rAF tick instead (where the
  // prune was *decided*) would apply it a frame before React has actually removed the
  // element, producing a one-frame visual jump.
  useLayoutEffect(() => {
    const seq = pendingPruneAnchorSeqRef.current;
    if (seq === null) return;
    pendingPruneAnchorSeqRef.current = null;
    const inner = innerRef.current;
    if (!inner) return;
    const el = inner.querySelector<HTMLElement>(`a[data-seq="${seq}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().left - pendingPruneAnchorLeftRef.current;
    offsetRef.current += delta;
    inner.style.transform = `translateX(${-offsetRef.current}px)`;
  }, [cards]);

  useEffect(() => {
    const track = trackRef.current;
    const inner = innerRef.current;
    if (!track || !inner || projects.length === 0) return;
    let rafId = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dtSec = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      offsetRef.current += AUTOSCROLL_SPEED * dtSec;
      inner.style.transform = `translateX(${-offsetRef.current}px)`;

      // Scoped to the card anchors specifically — each card also has a nested <video>
      // sharing the same data-seq, which would otherwise double-count every card here.
      const cardEls = inner.querySelectorAll<HTMLElement>('a[data-seq]');
      const trackRect = track.getBoundingClientRect();

      // Keep enough cards queued up ahead that the tail never catches up with the viewport.
      const lastEl = cardEls[cardEls.length - 1];
      if (lastEl && lastEl.getBoundingClientRect().right < trackRect.right + APPEND_BUFFER_PX) {
        const project = projects[nextProjectIdxRef.current]!;
        nextProjectIdxRef.current = (nextProjectIdxRef.current + 1) % projects.length;
        setCards((prev) => [...prev, { seq: nextSeqRef.current++, project }]);
      }

      // Drop cards that have fully scrolled past the left edge. The actual offset
      // compensation happens in the layout effect above, once this lands in the DOM.
      // Only ever one prune in flight at a time: if the DOM hasn't caught up with a
      // previous prune yet, `cardEls[0]`/`cardEls[1]` are still the stale (already
      // superseded) elements, and re-anchoring on them here would overwrite the
      // in-flight anchor with the wrong element to re-measure after commit.
      const firstEl = cardEls[0];
      const secondEl = cardEls[1];
      if (
        pendingPruneAnchorSeqRef.current === null
        && firstEl && secondEl
        && firstEl.getBoundingClientRect().right < trackRect.left - PRUNE_MARGIN_PX
      ) {
        pendingPruneAnchorSeqRef.current = Number(secondEl.dataset.seq);
        pendingPruneAnchorLeftRef.current = secondEl.getBoundingClientRect().left;
        setCards((prev) => prev.slice(1));
      }

      const centerX = trackRect.left + trackRect.width / 2;
      let closestSeq: number | null = null;
      let closestDist = Infinity;
      for (const el of cardEls) {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(r.left + r.width / 2 - centerX);
        if (dist < closestDist) {
          closestDist = dist;
          closestSeq = Number(el.dataset.seq);
        }
      }
      setCenterSeq((prev) => (prev === closestSeq ? prev : closestSeq));

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [projects]);

  const activeSeq = hoveredSeq ?? centerSeq;
  // The card right after the active one in scroll order — the only one worth buffering
  // ahead of time. Everything else stays untouched until its turn comes, so we never
  // download more than ~2 clips at once.
  const nextUrl = (() => {
    if (activeSeq === null) return null;
    const idx = cards.findIndex((c) => c.seq === activeSeq);
    if (idx < 0) return null;
    return cards[idx + 1]?.project.previewClipUrl ?? null;
  })();

  // Warm the browser's HTTP cache for the upcoming clip with a plain fetch() — deliberately
  // NOT touching the <video> element itself (no .load()/preload toggling). Doing that used
  // to fire a real "preload" network request on the element, and then calling .play() on
  // the same element once it became active fired a *second*, higher-priority request for
  // the same resource — Chrome cancels the loser of that race, which is the "(canceled)"
  // request visible in DevTools. A background fetch() populates the cache without ever
  // putting the video element itself into a loading state, so its first (and only) real
  // request — the one .play() makes below — is a cache hit instead of a race.
  useEffect(() => {
    if (!nextUrl || prefetchedUrlsRef.current.has(nextUrl)) return;
    prefetchedUrlsRef.current.add(nextUrl);
    fetch(nextUrl).catch(() => {});
  }, [nextUrl]);

  // Every card keeps its own <video poster=…> mounted permanently until it's pruned — only
  // play()/pause() toggles here, which is what avoids the black-frame flash: the poster
  // covers the gap until data is ready, and by the time a card becomes active its clip has
  // usually already been prefetched above.
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    for (const el of inner.querySelectorAll<HTMLVideoElement>('video[data-seq]')) {
      const seq = Number(el.dataset.seq);
      if (seq === activeSeq) {
        if (el.paused) el.play().catch(() => {});
      } else if (!el.paused) {
        el.pause();
      }
    }
  }, [activeSeq]);

  if (projects.length === 0) return null;

  return (
    <section className="hl-preview-strip" aria-hidden="true">
      <div className="hl-preview-track" ref={trackRef}>
        <div className="hl-preview-track-inner" ref={innerRef}>
          {cards.map(({ seq, project }) => {
            const active = seq === activeSeq;
            return (
              <Link
                key={seq}
                to={`/demo-projects/${project.id}`}
                className={`hl-preview-card${active ? ' hl-preview-card--active' : ''}`}
                data-seq={seq}
                style={{ width: previewCardWidth(project.aspectRatio) }}
                onMouseEnter={() => {
                  window.clearTimeout(hoverTimeoutRef.current);
                  hoverTimeoutRef.current = window.setTimeout(() => setHoveredSeq(seq), 120);
                }}
                onMouseLeave={() => {
                  window.clearTimeout(hoverTimeoutRef.current);
                  setHoveredSeq((prev) => (prev === seq ? null : prev));
                }}
                tabIndex={-1}
              >
                <video
                  className="hl-preview-media"
                  data-seq={seq}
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
            <Link to="/guide" className="hl-text-link hl-top-guide-link">
              {t('userGuide')}
            </Link>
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

        <LandingPreviewStrip />
      </div>

      <LandingAbout lang={lang} />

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
