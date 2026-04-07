import { Link } from 'react-router-dom';
import { EFFECT_REGISTRY, effectNames } from '@shared/effects/registry.js';
import { THEMES } from '../theme.js';
import { useT } from '../i18n/index.js';

const copy = {
  en: {
    badge: 'Official user guide',
    title: 'How to create and export audio visualizers',
    intro:
      'This guide matches the current app build and focuses on practical steps without outdated controls.',
    stats: {
      effects: 'effects',
      themes: 'themes',
      langs: 'languages',
    },
    actions: {
      start: 'Open Editor',
      renders: 'Open Renders',
    },
    quickStartTitle: 'Quick start in 5 steps',
    quickStart: [
      'Open the editor and load an audio file in Source.',
      'Press play and tune Sensitivity / Smoothing.',
      'Add Effect, Text, or Image layers in the Layers panel.',
      'Pick aspect ratio and canvas settings in Visual.',
      'Export in Output: On This Device or Via Server.',
    ],
    sections: {
      audioTitle: 'Audio Sources',
      audioBody:
        'You can use file upload, microphone, or system audio (Display Audio in Chrome/Edge). Drag and drop of audio files is supported.',
      layersTitle: 'Layers and Timeline',
      layersBody:
        'Combine Effect, Text, and Image layers. Each layer has opacity, blend mode, transform, crop, and optional per-layer audio reaction settings. Timeline mode lets you set start/end times.',
      exportTitle: 'Export Modes',
      exportBody:
        'On This Device uses WebCodecs (best in Chrome/Edge). Via Server works in any browser, supports queueing, and stores rendered files for up to 24 hours.',
      projectsTitle: 'Projects and Account',
      projectsBody:
        'When logged in, you can save projects to cloud, load them from the top bar, and manage rendered videos from the Renders tab.',
    },
    effectsTitle: 'Available effects',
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
    faqTitle: 'FAQ',
    faq: [
      {
        q: 'Export button is disabled',
        a: 'Load an audio file first and wait until any active render is finished.',
      },
      {
        q: 'Local export fails',
        a: 'Use Chrome or Edge with WebCodecs support, or switch to Via Server mode.',
      },
      {
        q: 'No system audio captured',
        a: 'In the screen-share dialog, enable audio sharing and pick a tab/window that has sound.',
      },
      {
        q: 'Preview is laggy',
        a: 'Lower preview resolution in the player bar. It affects only preview, not final export quality.',
      },
    ],
    screenshotTitle: 'Interface reference',
    legalTitle: 'Legal',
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
    badge: 'Официальный гайд',
    title: 'Как собирать и экспортировать аудио-визуализаторы',
    intro:
      'Этот гайд соответствует текущей версии приложения и описывает только актуальные действия и элементы интерфейса.',
    stats: {
      effects: 'эффектов',
      themes: 'тем',
      langs: 'языка',
    },
    actions: {
      start: 'Открыть редактор',
      renders: 'Открыть рендеры',
    },
    quickStartTitle: 'Быстрый старт за 5 шагов',
    quickStart: [
      'Открой редактор и загрузи аудиофайл в разделе Source.',
      'Запусти воспроизведение и подстрой Sensitivity / Smoothing.',
      'Добавь слои Effect, Text или Image в панели Layers.',
      'Выбери соотношение сторон и настройки холста в Visual.',
      'Экспортируй в Output: On This Device или Via Server.',
    ],
    sections: {
      audioTitle: 'Источники аудио',
      audioBody:
        'Доступны загрузка файла, микрофон и системный звук (Display Audio в Chrome/Edge). Поддерживается drag-and-drop аудиофайлов.',
      layersTitle: 'Слои и таймлайн',
      layersBody:
        'Можно комбинировать Effect, Text и Image слои. У каждого слоя есть прозрачность, режим наложения, трансформ, кроп и отдельные аудио-настройки реакции. В режиме таймлайна задаются start/end.',
      exportTitle: 'Режимы экспорта',
      exportBody:
        'On This Device использует WebCodecs (лучше всего в Chrome/Edge). Via Server работает в любом браузере, поддерживает очередь и хранит файлы рендера до 24 часов.',
      projectsTitle: 'Проекты и аккаунт',
      projectsBody:
        'После входа можно сохранять проекты в облако, загружать их из top bar и управлять готовыми видео во вкладке Renders.',
    },
    effectsTitle: 'Доступные эффекты',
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
    faqTitle: 'FAQ',
    faq: [
      {
        q: 'Кнопка экспорта неактивна',
        a: 'Сначала загрузи аудиофайл и дождись завершения текущего рендера, если он уже запущен.',
      },
      {
        q: 'Локальный экспорт не работает',
        a: 'Используй Chrome или Edge с поддержкой WebCodecs, либо переключись на Via Server.',
      },
      {
        q: 'Не захватывается системный звук',
        a: 'В окне шаринга включи передачу аудио и выбери вкладку/окно, где действительно есть звук.',
      },
      {
        q: 'Тормозит превью',
        a: 'Уменьши разрешение превью в нижней панели. На качество итогового экспорта это не влияет.',
      },
    ],
    screenshotTitle: 'Ориентир по интерфейсу',
    legalTitle: 'Юридическая информация',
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

const screenshots = [
  { src: '/screenshots/app-main.png', alt: 'Main editor' },
  { src: '/screenshots/layer-expanded.png', alt: 'Layer settings' },
  { src: '/screenshots/export-panel.png', alt: 'Export panel' },
];

export default function GuidePage() {
  const { lang } = useT();
  const text = copy[lang];
  const effects = effectNames.map((name) => EFFECT_REGISTRY[name].label[lang]);

  return (
    <main className="guide-page">
      <div className="guide-shell">
        <section className="guide-hero">
          <p className="guide-badge">{text.badge}</p>
          <h1>{text.title}</h1>
          <p className="guide-lead">{text.intro}</p>
          <div className="guide-stat-row">
            <span className="guide-stat">{effectNames.length} {text.stats.effects}</span>
            <span className="guide-stat">{THEMES.length} {text.stats.themes}</span>
            <span className="guide-stat">2 {text.stats.langs}</span>
          </div>
          <div className="guide-action-row">
            <Link to="/new" className="guide-action-btn guide-action-btn--primary">{text.actions.start}</Link>
            <Link to="/app?tab=renders" className="guide-action-btn">{text.actions.renders}</Link>
          </div>
        </section>

        <section className="guide-block">
          <h2>{text.quickStartTitle}</h2>
          <ol className="guide-steps">
            {text.quickStart.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        <section className="guide-grid">
          <article className="guide-card">
            <h3>{text.sections.audioTitle}</h3>
            <p>{text.sections.audioBody}</p>
          </article>
          <article className="guide-card">
            <h3>{text.sections.layersTitle}</h3>
            <p>{text.sections.layersBody}</p>
          </article>
          <article className="guide-card">
            <h3>{text.sections.exportTitle}</h3>
            <p>{text.sections.exportBody}</p>
          </article>
          <article className="guide-card">
            <h3>{text.sections.projectsTitle}</h3>
            <p>{text.sections.projectsBody}</p>
          </article>
        </section>

        <section className="guide-block">
          <h2>{text.effectsTitle}</h2>
          <div className="guide-chip-cloud">
            {effects.map((effect) => (
              <span key={effect} className="guide-chip">{effect}</span>
            ))}
          </div>
        </section>

        <section className="guide-block">
          <h2>{text.screenshotTitle}</h2>
          <div className="guide-shot-grid">
            {screenshots.map((shot) => (
              <figure key={shot.src} className="guide-shot">
                <img src={shot.src} alt={shot.alt} loading="lazy" />
              </figure>
            ))}
          </div>
        </section>

        <section className="guide-block">
          <h2>{text.shortcutsTitle}</h2>
          <div className="guide-shortcuts">
            {text.shortcuts.map(([key, desc]) => (
              <div key={key} className="guide-shortcut-row">
                <kbd>{key}</kbd>
                <span>{desc}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="guide-block">
          <h2>{text.faqTitle}</h2>
          <div className="guide-faq-list">
            {text.faq.map((item) => (
              <details key={item.q} className="guide-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="guide-block">
          <h2>{text.legalTitle}</h2>
          <div className="guide-legal-links">
            <Link to="/privacy" className="guide-legal-link">{text.legalLinks.privacy}</Link>
            <Link to="/terms" className="guide-legal-link">{text.legalLinks.terms}</Link>
            <Link to="/cookies" className="guide-legal-link">{text.legalLinks.cookies}</Link>
            <Link to="/data-rights" className="guide-legal-link">{text.legalLinks.rights}</Link>
            <Link to="/security" className="guide-legal-link">{text.legalLinks.security}</Link>
            <Link to="/copyright" className="guide-legal-link">{text.legalLinks.copyright}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
