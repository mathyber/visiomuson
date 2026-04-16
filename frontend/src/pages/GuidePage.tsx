import { Link } from 'react-router-dom';
import { EFFECT_REGISTRY, getEffectNamesForRole } from '@shared/effects/registry.js';
import { useAuth } from '../auth/AuthContext.js';
import { THEMES } from '../theme.js';
import { useT } from '../i18n/index.js';

const copy = {
  en: {
    badge: 'Product Docs',
    title: 'Visiomuson Documentation',
    intro:
      'Technical guide for building, styling, exporting, and operating audio-reactive visuals in the current Visiomuson build.',
    navTitle: 'Guide',
    stats: {
      effects: 'effects',
      themes: 'themes',
      langs: 'languages',
    },
    actions: {
      editor: 'Open Editor',
      renders: 'Renders',
    },
    sections: [
      ['quick-start', 'Quick Start'],
      ['workflows', 'Workflows'],
      ['specs', 'Technical Specs'],
      ['pipeline', 'Render Pipeline'],
      ['themes', 'Themes'],
      ['effects', 'Effects'],
      ['shortcuts', 'Shortcuts'],
      ['faq', 'Troubleshooting'],
      ['legal', 'Legal'],
    ],
    quickStartTitle: 'Quick start',
    quickStartLead:
      'Use this path when you need a working export fast and do not want to over-tune the project upfront.',
    quickStartSteps: [
      'Open `/new` and load an audio source.',
      'Press Play and calibrate `Sensitivity` and `Smoothing`.',
      'Add an Effect layer, then optional Text or Image overlays.',
      'Set canvas format, FPS, and output profile.',
      'Run local export with WebCodecs or switch to server rendering.',
    ],
    workflowsTitle: 'Primary workflows',
    workflows: [
      {
        title: 'Single-track visualizer',
        body:
          'Start with one effect layer, tune amplitude response, then add branding as a text or image overlay.',
      },
      {
        title: 'Layered social clip',
        body:
          'Combine multiple effect and overlay layers, trim them in timeline mode, and export vertical or square formats.',
      },
      {
        title: 'Cloud-backed project',
        body:
          'Sign in to persist projects, reopen them later, and track render jobs from the Renders tab.',
      },
      {
        title: 'Compatibility fallback',
        body:
          'If browser-side encoding is unstable, move the same project to server mode without rebuilding the scene.',
      },
    ],
    specsTitle: 'Technical specs',
    specsRows: [
      ['Supported browsers', 'Chrome, Edge, Firefox, Safari'],
      ['Best local export support', 'Chrome and Edge via WebCodecs'],
      ['Render modes', 'On This Device, Via Server'],
      ['Layer types', 'Effect, Text, Image'],
      ['Project persistence', 'Cloud save/load for authenticated users'],
      ['Server file retention', 'Up to 24 hours'],
      ['Theme IDs', 'standard, light, ultra-black, blue'],
      ['Languages', 'English, Russian'],
    ],
    profilesTitle: 'Recommended export profiles',
    profiles: [
      {
        name: 'Preview',
        meta: 'Fast iteration',
        body: 'Use reduced preview resolution and a lighter composition to validate timing and response.',
      },
      {
        name: 'Social',
        meta: 'Vertical / square delivery',
        body: 'Use 9:16 or 1:1 canvas, keep typography large, and avoid visually dense layer stacks.',
      },
      {
        name: 'Master',
        meta: 'Final delivery',
        body: 'Use final FPS, final bitrate, and switch to server mode when local encoding becomes unreliable.',
      },
    ],
    pipelineTitle: 'Render pipeline',
    pipeline: [
      ['Input', 'Audio file, microphone, or captured system audio is loaded into the analyser chain.'],
      ['Analysis', 'Time-domain and frequency data are normalized for visual response and beat-sensitive motion.'],
      ['Composition', 'Layers are resolved in order with transform, blend, crop, and opacity settings.'],
      ['Encoding', 'Frames are encoded locally in-browser or remotely on the backend renderer.'],
      ['Delivery', 'The final video is downloaded locally or attached to the server renders list.'],
    ],
    themesTitle: 'Theme system',
    themesLead:
      'Theme selection is stored locally and applied at the root level through the `data-theme` attribute.',
    themeDescriptions: {
      standard: 'Neutral dark workspace for default editing sessions.',
      light: 'Light UI for bright environments and lower contrast fatigue.',
      'ultra-black': 'Maximum dark contrast for low-light work.',
      blue: 'Cool-toned interface for a more technical, console-like workspace.',
    },
    effectsTitle: 'Effect catalog',
    effectsLead:
      'Available effects depend on the shared registry and are rendered directly from the current application build.',
    shortcutsTitle: 'Keyboard shortcuts',
    shortcuts: [
      ['Space', 'Play / Pause'],
      ['F', 'Fullscreen'],
      ['R', 'Start / Stop recording'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Y', 'Redo'],
      ['Ctrl + D', 'Duplicate active layer'],
      ['Delete', 'Remove active layer'],
      ['Ctrl + S', 'Save project'],
    ],
    faqTitle: 'Troubleshooting',
    faq: [
      {
        q: 'Export control is disabled',
        a: 'Load audio first and wait for any currently running render to finish before starting a new one.',
      },
      {
        q: 'Local export fails',
        a: 'Use Chrome or Edge with WebCodecs support, or move the same project to Via Server mode.',
      },
      {
        q: 'System audio is missing',
        a: 'Enable audio sharing in the browser capture dialog and make sure the selected tab or window is actually producing sound.',
      },
      {
        q: 'Preview is slow',
        a: 'Lower preview resolution first. This affects editor responsiveness, not final export quality.',
      },
    ],
    legalTitle: 'Legal references',
    legalLead:
      'Use these documents for policy, compliance, rights handling, and service terms.',
    legalLinks: {
      privacy: 'Privacy Policy',
      terms: 'Terms of Service',
      cookies: 'Cookie Policy',
      rights: 'Data Rights',
      security: 'Security',
      copyright: 'Copyright',
    },
  },
  ru: {
    badge: 'Product Docs',
    title: 'Документация Visiomuson',
    intro:
      'Технический гайд по сборке, стилизации, экспорту и эксплуатации аудиореактивных визуалов в текущем билде Visiomuson.',
    navTitle: 'Гайд',
    stats: {
      effects: 'эффектов',
      themes: 'тем',
      langs: 'языка',
    },
    actions: {
      editor: 'Открыть редактор',
      renders: 'Рендеры',
    },
    sections: [
      ['quick-start', 'Быстрый старт'],
      ['workflows', 'Сценарии'],
      ['specs', 'Тех. данные'],
      ['pipeline', 'Пайплайн'],
      ['themes', 'Темы'],
      ['effects', 'Эффекты'],
      ['shortcuts', 'Шорткаты'],
      ['faq', 'Проблемы'],
      ['legal', 'Юридическое'],
    ],
    quickStartTitle: 'Быстрый старт',
    quickStartLead:
      'Этот сценарий нужен, когда надо быстро получить рабочий экспорт без долгой первоначальной настройки проекта.',
    quickStartSteps: [
      'Открой `/new` и загрузи источник аудио.',
      'Запусти воспроизведение и подстрой `Sensitivity` и `Smoothing`.',
      'Добавь Effect-слой, затем при необходимости Text или Image overlay.',
      'Настрой формат холста, FPS и профиль вывода.',
      'Запусти локальный экспорт через WebCodecs или переключись на серверный рендер.',
    ],
    workflowsTitle: 'Основные сценарии',
    workflows: [
      {
        title: 'Визуализатор для одного трека',
        body:
          'Начни с одного effect-слоя, настрой реакцию на амплитуду, затем добавь брендинг как text/image overlay.',
      },
      {
        title: 'Многослойный social clip',
        body:
          'Комбинируй несколько effect и overlay-слоёв, режь их в timeline mode и экспортируй в vertical или square.',
      },
      {
        title: 'Проект с облачным сохранением',
        body:
          'Авторизуйся, чтобы сохранять проекты, открывать их позже и отслеживать render jobs во вкладке Renders.',
      },
      {
        title: 'Совместимость через fallback',
        body:
          'Если браузерное кодирование нестабильно, переведи тот же проект в server mode без пересборки сцены.',
      },
    ],
    specsTitle: 'Технические данные',
    specsRows: [
      ['Поддерживаемые браузеры', 'Chrome, Edge, Firefox, Safari'],
      ['Лучший локальный экспорт', 'Chrome и Edge через WebCodecs'],
      ['Режимы рендера', 'On This Device, Via Server'],
      ['Типы слоёв', 'Effect, Text, Image'],
      ['Сохранение проектов', 'Cloud save/load для авторизованных пользователей'],
      ['Хранение серверных файлов', 'До 24 часов'],
      ['ID тем', 'standard, light, ultra-black, blue'],
      ['Языки', 'English, Russian'],
    ],
    profilesTitle: 'Рекомендуемые профили экспорта',
    profiles: [
      {
        name: 'Preview',
        meta: 'Быстрая итерация',
        body: 'Используй пониженное preview-resolution и более лёгкую композицию, чтобы проверить тайминг и реакцию.',
      },
      {
        name: 'Social',
        meta: 'Vertical / square',
        body: 'Используй 9:16 или 1:1, держи типографику крупной и не перегружай сцену тяжёлым стеком слоёв.',
      },
      {
        name: 'Master',
        meta: 'Финальный файл',
        body: 'Используй финальные FPS и bitrate, а при нестабильном локальном кодировании переходи в server mode.',
      },
    ],
    pipelineTitle: 'Пайплайн рендера',
    pipeline: [
      ['Input', 'Аудиофайл, микрофон или системный звук загружается в цепочку анализатора.'],
      ['Analysis', 'Time-domain и frequency data нормализуются для визуальной реакции и beat-чувствительного движения.'],
      ['Composition', 'Слои собираются по порядку с transform, blend, crop и opacity настройками.'],
      ['Encoding', 'Кадры кодируются локально в браузере или удалённо на backend renderer.'],
      ['Delivery', 'Итоговое видео скачивается локально или попадает в список серверных рендеров.'],
    ],
    themesTitle: 'Система тем',
    themesLead:
      'Выбор темы хранится локально и применяется на root-уровне через атрибут `data-theme`.',
    themeDescriptions: {
      standard: 'Нейтральная тёмная рабочая тема по умолчанию.',
      light: 'Светлый интерфейс для яркого окружения и меньшей контрастной усталости.',
      'ultra-black': 'Максимально тёмный режим для low-light работы.',
      blue: 'Холодный интерфейс с более техничным, console-like характером.',
    },
    effectsTitle: 'Каталог эффектов',
    effectsLead:
      'Набор эффектов зависит от shared registry и строится прямо из текущего билда приложения.',
    shortcutsTitle: 'Горячие клавиши',
    shortcuts: [
      ['Space', 'Воспроизведение / Пауза'],
      ['F', 'Полноэкранный режим'],
      ['R', 'Старт / стоп записи'],
      ['Ctrl + Z', 'Отменить'],
      ['Ctrl + Y', 'Повторить'],
      ['Ctrl + D', 'Дублировать активный слой'],
      ['Delete', 'Удалить активный слой'],
      ['Ctrl + S', 'Сохранить проект'],
    ],
    faqTitle: 'Типовые проблемы',
    faq: [
      {
        q: 'Кнопка экспорта неактивна',
        a: 'Сначала загрузи аудио и дождись завершения уже запущенного рендера перед стартом нового.',
      },
      {
        q: 'Локальный экспорт падает',
        a: 'Используй Chrome или Edge с поддержкой WebCodecs либо переведи тот же проект в Via Server mode.',
      },
      {
        q: 'Нет системного звука',
        a: 'Включи передачу аудио в диалоге захвата браузера и проверь, что выбранная вкладка или окно действительно воспроизводит звук.',
      },
      {
        q: 'Превью тормозит',
        a: 'Сначала снизь preview-resolution. Это влияет на отзывчивость редактора, но не на качество финального экспорта.',
      },
    ],
    legalTitle: 'Юридические ссылки',
    legalLead:
      'Используй эти документы для политики сервиса, комплаенса, прав на данные и условий использования.',
    legalLinks: {
      privacy: 'Privacy Policy',
      terms: 'Terms of Service',
      cookies: 'Cookie Policy',
      rights: 'Права данных',
      security: 'Security',
      copyright: 'Авторские права',
    },
  },
} as const;

export default function GuidePage() {
  const { user } = useAuth();
  const { lang } = useT();
  const text = copy[lang];
  const visibleEffectNames = getEffectNamesForRole(user?.role ?? 'user');
  const effects = visibleEffectNames.map((name) => EFFECT_REGISTRY[name].label[lang]);
  const legalLinks = [
    { to: '/privacy', label: text.legalLinks.privacy },
    { to: '/terms', label: text.legalLinks.terms },
    { to: '/cookies', label: text.legalLinks.cookies },
    { to: '/data-rights', label: text.legalLinks.rights },
    { to: '/security', label: text.legalLinks.security },
    { to: '/copyright', label: text.legalLinks.copyright },
  ];

  return (
    <main className="guide-page">
      <div className="guide-shell">
        <aside className="guide-sidebar">
          <div className="guide-sidebar-inner">
            <p className="guide-sidebar-kicker">{text.navTitle}</p>
            <nav className="guide-sidebar-nav" aria-label={text.navTitle}>
              {text.sections.map(([id, label]) => (
                <a key={id} className="guide-sidebar-link" href={`#${id}`}>
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        <div className="guide-content">
          <section className="guide-hero">
            <p className="guide-badge">{text.badge}</p>
            <h1>{text.title}</h1>
            <p className="guide-lead">{text.intro}</p>
            <div className="guide-stat-row">
              <span className="guide-stat">{visibleEffectNames.length} {text.stats.effects}</span>
              <span className="guide-stat">{THEMES.length} {text.stats.themes}</span>
              <span className="guide-stat">2 {text.stats.langs}</span>
            </div>
            <div className="guide-action-row">
              <Link to="/new" className="guide-action-btn guide-action-btn--primary">{text.actions.editor}</Link>
              <Link to="/app?tab=renders" className="guide-action-btn">{text.actions.renders}</Link>
            </div>
          </section>

          <section className="guide-section" id="quick-start">
            <div className="guide-section-header">
              <p className="guide-section-kicker">01</p>
              <h2>{text.quickStartTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.quickStartLead}</p>
            <ol className="guide-steps">
              {text.quickStartSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>

          <section className="guide-section" id="workflows">
            <div className="guide-section-header">
              <p className="guide-section-kicker">02</p>
              <h2>{text.workflowsTitle}</h2>
            </div>
            <div className="guide-card-grid">
              {text.workflows.map((item) => (
                <article key={item.title} className="guide-panel">
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="specs">
            <div className="guide-section-header">
              <p className="guide-section-kicker">03</p>
              <h2>{text.specsTitle}</h2>
            </div>
            <div className="guide-table">
              {text.specsRows.map(([name, value]) => (
                <div key={name} className="guide-table-row">
                  <div className="guide-table-key">{name}</div>
                  <div className="guide-table-value">{value}</div>
                </div>
              ))}
            </div>
            <h3 className="guide-subtitle">{text.profilesTitle}</h3>
            <div className="guide-profile-grid">
              {text.profiles.map((profile) => (
                <article key={profile.name} className="guide-profile">
                  <div className="guide-profile-top">
                    <h4>{profile.name}</h4>
                    <span>{profile.meta}</span>
                  </div>
                  <p>{profile.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="pipeline">
            <div className="guide-section-header">
              <p className="guide-section-kicker">04</p>
              <h2>{text.pipelineTitle}</h2>
            </div>
            <div className="guide-pipeline">
              {text.pipeline.map(([title, body]) => (
                <article key={title} className="guide-pipeline-item">
                  <span className="guide-pipeline-index">{title}</span>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="themes">
            <div className="guide-section-header">
              <p className="guide-section-kicker">05</p>
              <h2>{text.themesTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.themesLead}</p>
            <div className="guide-theme-grid">
              {THEMES.map((themeId) => (
                <article key={themeId} className={`guide-theme-card guide-theme-card--${themeId}`}>
                  <p className="guide-theme-id">{themeId}</p>
                  <p className="guide-theme-copy">{text.themeDescriptions[themeId]}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="effects">
            <div className="guide-section-header">
              <p className="guide-section-kicker">06</p>
              <h2>{text.effectsTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.effectsLead}</p>
            <div className="guide-chip-cloud">
              {effects.map((effect) => (
                <span key={effect} className="guide-chip">{effect}</span>
              ))}
            </div>
          </section>

          <section className="guide-section" id="shortcuts">
            <div className="guide-section-header">
              <p className="guide-section-kicker">07</p>
              <h2>{text.shortcutsTitle}</h2>
            </div>
            <div className="guide-shortcuts">
              {text.shortcuts.map(([key, description]) => (
                <div key={key} className="guide-shortcut-row">
                  <kbd>{key}</kbd>
                  <span>{description}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="guide-section" id="faq">
            <div className="guide-section-header">
              <p className="guide-section-kicker">08</p>
              <h2>{text.faqTitle}</h2>
            </div>
            <div className="guide-faq-list">
              {text.faq.map((item) => (
                <details key={item.q} className="guide-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </section>

          <section className="guide-section" id="legal">
            <div className="guide-section-header">
              <p className="guide-section-kicker">09</p>
              <h2>{text.legalTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.legalLead}</p>
            <div className="guide-legal-grid">
              {legalLinks.map((item) => (
                <Link key={item.to} to={item.to} className="guide-legal-card">
                  <span>{item.label}</span>
                  <strong>Open</strong>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
