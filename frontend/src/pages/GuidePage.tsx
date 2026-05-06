import { Link } from 'react-router-dom';
import { EFFECT_REGISTRY, getEffectNamesForRole } from '@shared/effects/registry.js';
import { useAuth } from '../auth/AuthContext.js';
import { THEMES } from '../theme.js';
import { useT } from '../i18n/index.js';

const copy = {
  en: {
    badge: 'User guide',
    title: 'Visiomuson — how everything works',
    intro:
      'Visiomuson turns sound into motion: you stack reactive layers on a canvas, tune how they follow the track, then export a finished MP4. This page is the single reference for the current product build.',
    navTitle: 'On this page',
    stats: {
      effects: 'effects in this build',
      themes: 'UI themes',
      langs: 'interface languages',
    },
    actions: {
      editor: 'New project',
      dashboard: 'Account',
    },
    sections: [
      ['overview', 'Overview'],
      ['workspace', 'Editor layout'],
      ['audio', 'Audio sources'],
      ['layers', 'Layers'],
      ['export', 'Export'],
      ['account', 'Projects & account'],
      ['specs', 'Specs & limits'],
      ['pipeline', 'Render path'],
      ['themes', 'Themes'],
      ['effects', 'Effect catalog'],
      ['shortcuts', 'Shortcuts'],
      ['faq', 'FAQ'],
      ['legal', 'Legal'],
    ],
    overviewTitle: 'What you are building',
    overviewLead:
      'Each project is a timed composition: an audio-driven scene made of ordered layers (effects, spectrum bars, vector shapes, text, images). The preview in the browser uses the same layer logic as export, so what you see while editing is the same scene the encoders render — only resolution and codec differ.',
    overviewSteps: [
      'Pick or capture audio, then set sensitivity and smoothing so the motion matches the track.',
      'Choose canvas aspect ratio and resolution; add layers from bottom to top like any graphics stack.',
      'Use timeline mode when you need trims, fades, or different layers active in different parts of the song.',
      'When the look is right, run a short encode for a sanity check, then export the final file at the target resolution.',
    ],
    workspaceTitle: 'Editor layout',
    workspaceLead:
      'The `/projects/new` and `/projects/:id` routes open the full editor. The screen is split between the live canvas, layer management, and export controls.',
    workspaceZones: [
      {
        title: 'Canvas & transport',
        body:
          'Central preview, playback head, and fullscreen toggle. Drag overlays on the canvas; use snap guides that align to other layers and crop frames.',
      },
      {
        title: 'Layer sidebar',
        body:
          'Reorder layers, duplicate, solo visibility, and open the inspector for the active layer. Add effect, spectrum, shape, text, or image layers from the header of the list.',
      },
      {
        title: 'Export panel',
        body:
          'Choose export settings for WebCodecs in Chrome or Edge, then set FPS, bitrate, range, and format. Preflight messages explain blocked exports before you spend time waiting.',
      },
    ],
    audioTitle: 'Audio sources',
    audioLead:
      'The analyser needs a stable stream. You can switch sources without rebuilding the project.',
    audioBullets: [
      'Upload a file from disk — best for repeatable exports and A/B tweaks.',
      'Use the microphone for live performance tests.',
      'Capture system or tab audio through the browser; confirm the share dialog includes audio, or the meters stay flat.',
    ],
    layersTitle: 'Layer types & stacking',
    layersLead:
      'Layers draw in list order from bottom to top. Each layer has opacity, blend mode, transform, and optional animation tied to beats or levels.',
    layerCards: [
      {
        title: 'Effect',
        body:
          'Full-screen generative visuals from the shared effect registry (aurora, tunnels, particles, and similar).',
      },
      {
        title: 'Spectrum',
        body:
          'Frequency bars and circular spectrum layouts that track the FFT bins directly.',
      },
      {
        title: 'Shape',
        body:
          'Vector shapes with stroke and fill; useful for minimal layouts and geometric motion.',
      },
      {
        title: 'Text',
        body:
          'Google or system fonts, alignment, stroke, and glow. Keep type large for vertical social formats.',
      },
      {
        title: 'Image',
        body:
          'Raster artwork with crop rectangle and transform; ideal for logos and textures.',
      },
    ],
    exportTitle: 'Export',
    exportLead:
      'The export pipeline reads the same project file you preview in the editor.',
    exportBullets: [
      'Export uses WebCodecs in the browser — low latency, up to 120 fps in capable Chrome/Edge builds.',
      'Use Chrome or Edge for MP4 export. Other browsers may fall back to slower or less compatible formats.',
      'Large 4K or 120fps exports depend on your machine, selected codec, free disk space, and project complexity.',
    ],
    profilesTitle: 'Suggested quality tiers',
    profiles: [
      {
        name: 'Draft',
        meta: 'Interactive tuning',
        body: 'Low preview resolution, fewer layers, short range. Validate motion and lip-sync to the beat before committing time.',
      },
      {
        name: 'Social',
        meta: '9:16 · 1:1',
        body: 'Prioritise legible typography and contrast; avoid stacking many translucent effects that muddy small screens.',
      },
      {
        name: 'Delivery',
        meta: 'Final file',
        body: 'Match your distribution FPS and bitrate caps. If local encoding drops frames or runs out of memory, reduce range, resolution, FPS, or layer complexity.',
      },
    ],
    accountTitle: 'Projects and media',
    accountLead:
      'Authenticated users unlock cloud persistence. Guests can still experiment in the editor, but saving and cross-device access require an account.',
    accountBullets: [
      'Projects tab lists saved work; open any row to return to the same `/projects/:id` editor session.',
      'My Audio stores uploaded tracks for reuse across projects.',
      'Demo gallery at `/demo-projects` clones curated examples into your workspace for learning.',
    ],
    specsTitle: 'Specs & limits',
    specsRows: [
      ['Browsers (UI)', 'Current Chrome, Edge, Firefox, Safari'],
      ['Local encode', 'Chrome or Edge with WebCodecs (no Safari/Firefox local encode)'],
      ['Server encode', 'Any supported browser; job runs remotely'],
      ['Layer kinds', 'Effect, spectrum, shape, text, image'],
      ['Auth features', 'Cloud project save, uploads library'],
      ['Interface languages', 'English, Russian (toggle in the shell)'],
      ['Theming', 'Four UI themes stored locally via `data-theme`'],
    ],
    pipelineTitle: 'From audio sample to MP4',
    pipeline: [
      { id: 'in', title: 'Capture', body: 'Decode audio into the analyser: file buffer, mic stream, or shared tab audio.' },
      { id: 'an', title: 'Analyse', body: 'RMS, peaks, and spectrum bins are normalised for per-layer modulation and beat cues.' },
      { id: 'cmp', title: 'Composite', body: 'Each frame clears the canvas, then layers paint in order with transforms, crops, masks, and blend modes.' },
      { id: 'enc', title: 'Encode', body: 'WebCodecs muxes video with the same master audio directly in the browser.' },
      { id: 'out', title: 'Deliver', body: 'Download or save the finished file immediately after encoding completes.' },
    ],
    themesTitle: 'Interface themes',
    themesLead:
      'Themes only change chrome colours and contrast — never your project colours. Preference is saved in local storage.',
    themeDescriptions: {
      standard: 'Balanced dark workspace tuned for long sessions.',
      light: 'Bright surfaces for daylight editing.',
      'ultra-black': 'Deep background for OLED-style contrast.',
      blue: 'Cool accent rails reminiscent of audio tools and terminals.',
    },
    effectsTitle: 'Registered effects',
    effectsLead:
      'Labels below reflect the shared registry in this build. Administrators may see additional experimental entries.',
    shortcutsTitle: 'Keyboard reference',
    shortcutsNote:
      'Replace Ctrl with Cmd on macOS for every shortcut below. Shortcuts are disabled while typing in inputs.',
    shortcuts: [
      ['Space', 'Play / pause'],
      ['F', 'Fullscreen canvas'],
      ['R', 'Start / stop browser recording'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Y', 'Redo'],
      ['Ctrl + D', 'Duplicate active layer'],
      ['Delete', 'Remove active layer'],
      ['Ctrl + S', 'Save project (cloud when signed in)'],
    ],
    faqTitle: 'Frequently asked',
    faq: [
      {
        q: 'Export controls stay greyed out',
        a: 'Load audio and wait for any in-flight render to finish. Preflight banners also block export when settings exceed allowed limits.',
      },
      {
        q: 'Export errors immediately',
        a: 'Confirm you are on Chrome or Edge with WebCodecs enabled. If hardware acceleration is off, turn it on and retry with a shorter range or lower resolution.',
      },
      {
        q: 'Preview stutters but export is fine',
        a: 'Lower the editor preview resolution; that control only affects live playback responsiveness, not the final encode dimensions.',
      },
      {
        q: 'Delete key does nothing',
        a: 'A layer must be selected in the list (click its row). Delete removes that layer; you can have zero layers and still keep background, transform, and audio.',
      },
      {
        q: 'System capture is silent',
        a: 'Re-share the tab or window with the “share audio” checkbox enabled, and make sure that source is actually playing sound.',
      },
      {
        q: 'Text or images differ slightly in the MP4',
        a: 'Browser font rendering can vary by platform, especially with web fonts. Re-save the project after swapping fonts or files, then re-run export.',
      },
    ],
    legalTitle: 'Policies & compliance',
    legalLead:
      'Read these if you handle personal data, need security assurances, or want licensing clarity.',
    legalOpen: 'Open',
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
    badge: 'Руководство',
    title: 'Visiomuson — как устроен сервис',
    intro:
      'Visiomuson превращает звук в движение: ты собираешь реактивные слои на холсте, настраиваешь связь с треком и выгружаешь готовый MP4. Здесь собрана актуальная картина продукта в одном месте.',
    navTitle: 'Разделы',
    stats: {
      effects: 'эффектов в билде',
      themes: 'тем оформления',
      langs: 'языка интерфейса',
    },
    actions: {
      editor: 'Новый проект',
      dashboard: 'Кабинет',
    },
    sections: [
      ['overview', 'Обзор'],
      ['workspace', 'Окно редактора'],
      ['audio', 'Источники звука'],
      ['layers', 'Слои'],
      ['export', 'Экспорт'],
      ['account', 'Проекты и аккаунт'],
      ['specs', 'Характеристики'],
      ['pipeline', 'Путь экспорта'],
      ['themes', 'Темы'],
      ['effects', 'Каталог эффектов'],
      ['shortcuts', 'Горячие клавиши'],
      ['faq', 'Вопросы'],
      ['legal', 'Правовые документы'],
    ],
    overviewTitle: 'Что именно ты собираешь',
    overviewLead:
      'Проект — это синхронизированная со звуком сцена: упорядоченный стек слоёв (эффекты, спектр, фигуры, текст, изображения). Логика превью в браузере совпадает с логикой экспорта: те же параметры слоёв, отличаются в основном разрешение и кодек.',
    overviewSteps: [
      'Подключи или захвати аудио, настрой чувствительность и сглаживание, чтобы движение совпало с ритмом.',
      'Задай пропорции и размер холста; наращивай слои снизу вверх, как в графическом стеке.',
      'Переключайся в режим таймлайна, если нужны обрезки, появление слоёв по частям трека или разная плотность эффектов.',
      'Когда картинка устраивает, сделай короткий прогон для проверки, затем экспортируй финальный файл в нужном разрешении.',
    ],
    workspaceTitle: 'Устройство редактора',
    workspaceLead:
      'Маршруты `/projects/new` и `/projects/:id` открывают полный редактор: превью по центру, слои и инспектор сбоку, экспорт и транспорт рядом.',
    workspaceZones: [
      {
        title: 'Холст и транспорт',
        body:
          'Живое превью, позиция воспроизведения, полноэкранный режим. Оверлеи перетаскиваются мышью; работают привязки к другим слоям и к рамкам кропа и текста.',
      },
      {
        title: 'Боковая панель слоёв',
        body:
          'Порядок рисования, дублирование, видимость и инспектор активного слоя. Из шапки списка добавляются эффект, спектр, фигура, текст и изображение.',
      },
      {
        title: 'Панель экспорта',
        body:
          'Экспорт через WebCodecs в Chrome/Edge, FPS, битрейт и диапазон кадров. Префлайт заранее объясняет, почему выгрузка заблокирована.',
      },
    ],
    audioTitle: 'Откуда берётся звук',
    audioLead:
      'Анализатору нужен стабильный поток. Источник можно сменить, не пересобирая сцену с нуля.',
    audioBullets: [
      'Файл с диска — лучший вариант для повторяемых экспортов и точных правок.',
      'Микрофон — для живых прогонов и быстрых тестов.',
      'Захват системы или вкладки через диалог браузера; без галочки «передавать аудио» метры останутся пустыми.',
    ],
    layersTitle: 'Типы слоёв и порядок',
    layersLead:
      'Слои рисуются списком снизу вверх. У каждого слоя — прозрачность, режим наложения, трансформация и анимация от уровня или бита.',
    layerCards: [
      {
        title: 'Эффект',
        body:
          'Полнокадровые генеративные визуалы из общего реестра (аврора, туннели, частицы и т.п.).',
      },
      {
        title: 'Спектр',
        body:
          'Столбцы и круговые схемы, завязанные на FFT.',
      },
      {
        title: 'Фигура',
        body:
          'Векторные формы со штрихом и заливкой — для минималистичных композиций.',
      },
      {
        title: 'Текст',
        body:
          'Шрифты Google или системные, выравнивание, обводка и свечение. Для вертикали держи кегль крупным.',
      },
      {
        title: 'Изображение',
        body:
          'Растр с кропом и трансформацией — логотипы и текстуры.',
      },
    ],
    exportTitle: 'Экспорт',
    exportLead:
      'Конвейер экспорта читает тот же проект, который ты видишь в превью редактора.',
    exportBullets: [
      'Экспорт использует WebCodecs в браузере: низкая задержка, до 120 fps в свежих Chrome/Edge.',
      'Для MP4 используй Chrome или Edge. Другие браузеры могут использовать более медленный или менее совместимый формат.',
      'Большие 4K или 120fps экспорты зависят от твоего железа, кодека, свободного места на диске и сложности проекта.',
    ],
    profilesTitle: 'Уровни качества',
    profiles: [
      {
        name: 'Черновик',
        meta: 'Быстрая настройка',
        body: 'Низкое превью, меньше слоёв, короткий отрезок. Проверяешь ритмику и «липкость» к биту, прежде чем ждать длинный рендер.',
      },
      {
        name: 'Соцсети',
        meta: '9:16 · 1:1',
        body: 'Акцент на читаемость текста и контраст; не перегружай стек полупрозрачными эффектами.',
      },
      {
        name: 'Финал',
        meta: 'Поставка',
        body: 'Совмести FPS и битрейт с площадкой. Если кодек падает или теряет кадры, снизь диапазон, разрешение, FPS или сложность слоёв.',
      },
    ],
    accountTitle: 'Проекты и медиатека',
    accountLead:
      'Облачное сохранение доступно после входа. Без аккаунта редактор всё равно работает, но проекты не синхронизируются между устройствами.',
    accountBullets: [
      'Вкладка «Проекты» — список сохранённых работ; открытие ведёт в тот же редактор `/projects/:id`.',
      '«Моё аудио» — загруженные треки для повторного использования.',
      'Галерея демо на `/demo-projects` клонирует примеры в твой аккаунт для разбора.',
    ],
    specsTitle: 'Характеристики и ограничения',
    specsRows: [
      ['Браузеры (интерфейс)', 'Актуальные Chrome, Edge, Firefox, Safari'],
      ['Экспорт', 'Chrome или Edge с WebCodecs (в Safari/Firefox MP4 через WebCodecs недоступен)'],
      ['Типы слоёв', 'Эффект, спектр, фигура, текст, изображение'],
      ['Функции с аккаунтом', 'Облачные проекты, библиотека загрузок'],
      ['Языки интерфейса', 'English, Русский (переключатель в оболочке)'],
      ['Темы', 'Четыре темы, настройка локально через `data-theme`'],
    ],
    pipelineTitle: 'От сэмпла до MP4',
    pipeline: [
      { id: 'in', title: 'Захват', body: 'Аудио попадает в анализатор: файл, микрофон или звук вкладки.' },
      { id: 'an', title: 'Анализ', body: 'RMS, пики и спектр нормализуются для модуляции слоёв и битовых акцентов.' },
      { id: 'cmp', title: 'Композитинг', body: 'Каждый кадр очищает холст, затем слои рисуются по порядку с трансформами, кропом, масками и blend.' },
      { id: 'enc', title: 'Кодирование', body: 'WebCodecs подмешивает к видео то же опорное аудио прямо в браузере.' },
      { id: 'out', title: 'Выдача', body: 'Готовый файл можно скачать или сохранить сразу после кодирования.' },
    ],
    themesTitle: 'Темы интерфейса',
    themesLead:
      'Темы меняют только оболочку редактора, не цвета проекта. Выбор хранится в local storage.',
    themeDescriptions: {
      standard: 'Сбалансированная тёмная тема для длинных сессий.',
      light: 'Светлые панели для работы при ярком освещении.',
      'ultra-black': 'Глубокий фон с упором на контраст OLED.',
      blue: 'Холодные акценты в духе аудио- и терминальных приложений.',
    },
    effectsTitle: 'Зарегистрированные эффекты',
    effectsLead:
      'Подписи соответствуют реестру в этом билде. У администраторов список может быть шире.',
    shortcutsTitle: 'Клавиши',
    shortcutsNote:
      'На macOS используй Cmd вместо Ctrl. Комбинации не срабатывают, пока фокус в поле ввода.',
    shortcuts: [
      ['Space', 'Пуск / пауза'],
      ['F', 'Полный экран холста'],
      ['R', 'Старт / стоп записи в браузере'],
      ['Ctrl + Z', 'Отменить'],
      ['Ctrl + Y', 'Повторить'],
      ['Ctrl + D', 'Дублировать активный слой'],
      ['Delete', 'Удалить активный слой'],
      ['Ctrl + S', 'Сохранить проект (в облаке при входе)'],
    ],
    faqTitle: 'Частые вопросы',
    faq: [
      {
        q: 'Экспорт не нажимается',
        a: 'Загрузи аудио и дождись завершения текущего рендера. Сообщения префлайта также блокируют старт, если параметры выходят за лимиты.',
      },
      {
        q: 'Экспорт сразу падает',
        a: 'Проверь Chrome или Edge с включённым WebCodecs. Если аппаратное ускорение отключено, включи его и попробуй короткий диапазон или меньшее разрешение.',
      },
      {
        q: 'Превью лагает, а файл нормальный',
        a: 'Снизь разрешение превью в редакторе — на финальный размер вывода это не влияет.',
      },
      {
        q: 'Delete не удаляет слой',
        a: 'Слой должен быть выбран в списке (клик по строке). Delete удаляет выбранный слой; слоёв может не быть — останутся фон, трансформ и аудио.',
      },
      {
        q: 'Захват системы без звука',
        a: 'Повтори демонстрацию вкладки или окна с включённой передачей звука и убедись, что источник реально играет.',
      },
      {
        q: 'Текст или картинка в MP4 чуть отличаются',
        a: 'Рендеринг шрифтов в браузере может немного отличаться между системами, особенно с web fonts. После смены шрифта или файла сохрани проект и перезапусти экспорт.',
      },
    ],
    legalTitle: 'Правовые документы',
    legalLead:
      'Для обработки персональных данных, вопросов безопасности и лицензирования контента.',
    legalOpen: 'Открыть',
    legalLinks: {
      privacy: 'Политика конфиденциальности',
      terms: 'Условия использования',
      cookies: 'Политика cookie',
      rights: 'Права на данные',
      security: 'Безопасность',
      copyright: 'Авторское право',
    },
  },
} as const;

function sectionKicker(index: number): string {
  return String(index + 1).padStart(2, '0');
}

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

  const sectionIndex = (id: string): number => text.sections.findIndex(([sid]) => sid === id);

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
              <Link to="/projects/new" className="guide-action-btn guide-action-btn--primary">{text.actions.editor}</Link>
              <Link to="/app" className="guide-action-btn">{text.actions.dashboard}</Link>
            </div>
          </section>

          <section className="guide-section" id="overview">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('overview'))}</p>
              <h2>{text.overviewTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.overviewLead}</p>
            <ol className="guide-steps">
              {text.overviewSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>

          <section className="guide-section" id="workspace">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('workspace'))}</p>
              <h2>{text.workspaceTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.workspaceLead}</p>
            <div className="guide-card-grid">
              {text.workspaceZones.map((item) => (
                <article key={item.title} className="guide-panel">
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="audio">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('audio'))}</p>
              <h2>{text.audioTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.audioLead}</p>
            <ul className="guide-bullets">
              {text.audioBullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="guide-section" id="layers">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('layers'))}</p>
              <h2>{text.layersTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.layersLead}</p>
            <div className="guide-card-grid">
              {text.layerCards.map((item) => (
                <article key={item.title} className="guide-panel">
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="export">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('export'))}</p>
              <h2>{text.exportTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.exportLead}</p>
            <ul className="guide-bullets">
              {text.exportBullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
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

          <section className="guide-section" id="account">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('account'))}</p>
              <h2>{text.accountTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.accountLead}</p>
            <ul className="guide-bullets">
              {text.accountBullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          <section className="guide-section" id="specs">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('specs'))}</p>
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
          </section>

          <section className="guide-section" id="pipeline">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('pipeline'))}</p>
              <h2>{text.pipelineTitle}</h2>
            </div>
            <div className="guide-pipeline">
              {text.pipeline.map((step) => (
                <article key={step.id} className="guide-pipeline-item">
                  <span className="guide-pipeline-index">{step.title}</span>
                  <p>{step.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="guide-section" id="themes">
            <div className="guide-section-header">
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('themes'))}</p>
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
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('effects'))}</p>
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
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('shortcuts'))}</p>
              <h2>{text.shortcutsTitle}</h2>
            </div>
            <p className="guide-note">{text.shortcutsNote}</p>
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
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('faq'))}</p>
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
              <p className="guide-section-kicker">{sectionKicker(sectionIndex('legal'))}</p>
              <h2>{text.legalTitle}</h2>
            </div>
            <p className="guide-section-lead">{text.legalLead}</p>
            <div className="guide-legal-grid">
              {legalLinks.map((item) => (
                <Link key={item.to} to={item.to} className="guide-legal-card">
                  <span>{item.label}</span>
                  <strong>{text.legalOpen}</strong>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
