?# Visiomuson — Developer Onboarding

> Актуально на: **август 2026**. Основано на анализе исходного кода + документов в `docs/`.

---

## Что это за проект

**Visiomuson** — веб-приложение для создания аудиореактивной визуализации и экспорта видеороликов. Пользователь загружает аудиофайл (или использует микрофон/экранный звук), добавляет слои (эффекты, изображения, текст, фигуры), настраивает внешний вид и экспортирует результат как видео.

Технически это — **SPA + Fastify API**, с двумя независимыми контекстами рендеринга, которые должны давать идентичный визуальный результат.

---

## Стек

| Слой | Технологии |
|---|---|
| Frontend | React 19 + TypeScript, Vite |
| Backend | Node.js, Fastify, SQLite (Drizzle ORM) |
| Effects/spectrum/audio-analysis | `frontend/src/visualizer/shared/` — frontend-internal, backend не использует |

---

## Структура проекта

```
musiclights/
├── frontend/src/
│   ├── App.tsx                    # Редакторный orchestrator (state + wiring, ~1300 строк)
│   ├── api/client.ts              # Типы и fetch-обёртки для API
│   ├── audio/                     # Web Audio API, AudioSourceManager
│   ├── auth/                      # AuthContext, login/register потоки
│   ├── components/                # Sidebar, CanvasArea, ExportPanel, модалки
│   ├── hooks/useRenderAndRecording.ts # Экспорт/запись + render settings
│   ├── hooks/useVisualHistory.ts  # Undo/Redo, dirty-state, debounced history
│   ├── i18n/index.tsx             # 1119 ключей EN / 1120 RU (почти одинаковый набор)
│   ├── layers/layerFactories.ts   # Фабрики слоёв (effect/image/text/shape)
│   ├── offline/OfflineRenderWorker.ts  # WebCodecs экспорт
│   ├── pages/                     # Страницы роутера (`/app` — `app/tabs.ts`: projects, my-audio, renders, profile; `/admin` — отдельно)
│   ├── visualizer/
│   │   ├── VisualizerEngine.ts    # RAF рендеринг (main thread)
│   │   ├── fontLoader.ts          # Ленивая загрузка шрифтов
│   │   ├── threeDEffects/         # WebGL 3D-эффекты (генератор '3d')
│   │   └── shared/                # Эффекты/спектры/аудио-утилиты — frontend-internal, бэкенд не использует
│   │       ├── effects/
│   │       │   ├── registry.ts    # Единый реестр всех эффектов
│   │       │   ├── BaseEffect.ts  # Базовый класс эффекта
│   │       │   └── *.ts           # конкретные эффекты из общего реестра
│   │       ├── spectrum/          # Реестр spectrum-рендереров, тем же паттерном
│   │       ├── audioAnalysis.ts   # FFT, beat detection
│   │       └── audioData.ts       # Интерфейс AudioData (40+ полей)
│   └── public/fonts/              # Встроенные .woff2 файлы
│
└── backend/src/
    ├── index.ts                   # Fastify, регистрация роутов
    ├── auth/                      # JWT, хэши паролей, верификация email
    └── projects/                  # CRUD проектов
```

---

## Запуск локально

```bash
# Установка зависимостей
npm install
npm --prefix frontend install
npm --prefix backend install

# Dev-режим (три процесса)
npm run dev:all           # фронт :43117, бэк :43119

# Или по отдельности:
npm run dev               # frontend
npm run dev:backend       # backend web (API + static)

# Production
npm run build:all
npm --prefix backend run migrate

# Проверки (базовый контур на 2026-04-08)
npm run test              # сейчас алиас на test:smoke
npm run test:smoke        # API smoke: health/config/unauthorized auth
npm run test:e2e          # текущий ad-hoc auth e2e (не CI-friendly)
```

Frontend проксирует `/api/*` на `:43119` через Vite proxy.

## CI (актуально)

В репозитории добавлен workflow: `.github/workflows/ci.yml`.

Текущий pipeline:
- install зависимостей (root + frontend + backend)
- `npm --prefix frontend run build`
- `npm --prefix backend run build`
- запуск backend и `npm run test:smoke`

Ограничение на текущий момент:
- обязательный merge gate (branch protection rule) на GitHub нужно включать отдельно в настройках репозитория.
- подробности по настройке и troubleshooting: `docs/CI.md`.

---

Рендер (live preview, локальный экспорт, запись) полностью клиентский — нет backend render-job
очереди и нет отдельного preflight/`complexityScore`-контракта поверх экспорта: это более раннее
проектное решение, от которого впоследствии отказались в пользу локального WebCodecs-экспорта
(§8.2 `docs/CURRENT_FUNCTIONALITY.md`). `ExportPanel.tsx` показывает предупреждения об экспорте
(например про уже идущий экспорт), но это чисто клиентская, advisory-логика, без серверного расчёта
"тяжести" рендера.

---

## Два контекста рендеринга

Это главный архитектурный факт проекта. Один и тот же кадр рендерится двумя разными способами — оба должны давать одинаковый результат:

| Контекст | Файл | Canvas API | Где запускается |
|---|---|---|---|
| **Live preview** | `frontend/src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` | RAF на main thread |
| **Локальный WebCodecs экспорт** (используется и для записи — см. ниже) | `frontend/src/offline/OfflineRenderWorker.ts` | `OffscreenCanvasRenderingContext2D` | Web Worker |

«Запись» не отдельный live-путь рендера: `useRenderAndRecording.ts` захватывает только звук
(`LiveAudioRecorder`, через `MediaStreamAudioDestinationNode`), а дальше прогоняет его через тот же
`OfflineRenderWorker`, что и обычный экспорт.

---

## Добавление поля в Layer — где что трогать

Это задокументировано в `CLAUDE.md` (корень проекта, раздел "Adding new Layer fields") — здесь
только суть, полная версия там.

Старое правило «трогай 5 мест на каждое новое поле» **больше не действует**: оно было нужно,
пока `VisualizerEngine.ts` и `OfflineRenderWorker.ts` каждый по отдельности вручную
переизобретали отрисовку каждого генератора и фикс-стека пост-обработки. После module-chain
миграции оба движка диспетчеризуют через одни и те же общие функции (`resolveGeneratorType()`,
`drawShape`/`drawText`/`renderSpectrum`/`BaseEffect.draw` и т. п. из `shared/`) — какие места
трогать, зависит от **вида** добавляемого поля:

- **новый параметр существующего генератора** (effect/spectrum/shape/text/image/3d/subtitles) —
  обычно 1 файл (своя схема параметров), ни один из движков трогать не нужно;
- **новый шаг цепочки пост-обработки** (сверх текущих `crop`/`pulse`/`warp`/`transform`/
  `layerMotion`/`postFx`) — реальный мультифайловый чеклист;
- **новый тип генератора** (8-й, сверх текущих 7) — тоже мультифайловый чеклист, но на практике
  редкий случай;
- **истинно layer-level поле** (`opacity`, `blendMode`, `transform`, `startTime`/`segments`) —
  обычно только `Layer`-интерфейс плюс то одно место, где эта настройка централизованно
  применяется.

Точные списки файлов по каждому случаю — в `CLAUDE.md`, случаи A–D.

### Бэкенд про поля `Layer` почти ничего не знает

`settings` в БД хранится как непрозрачный JSON — бэкенд не валидирует поля конкретных типов
слоёв построчно, единственное исключение — `backend/src/db/layerMigrations.ts`, который знает
форму слоя ровно настолько, насколько нужно для миграции старых данных на новую схему
(`layerType` → `modules[0]`, плоские поля shape/text/image → `shapeParams`/`textParams`/
`imageParams` и т. д.). Если меняешь форму `Layer` на фронтенде, туда лезть не нужно, если только
это не структурное изменение wire-формата, которое требует миграции существующих данных в БД.

---

## Система эффектов

**Единственный источник правды:** `frontend/src/visualizer/shared/effects/registry.ts`

Чтобы добавить новый эффект, достаточно:
1. Создать `frontend/src/visualizer/shared/effects/MyEffect.ts` (наследник `BaseEffect`)
2. Добавить одну запись в `EFFECT_REGISTRY` в `registry.ts`

Всё остальное (тип `EffectName`, UI-пикер) вытекает автоматически. Бэкенд про эффекты не знает вообще: `/api/config` отдаёт только палитры, никакой серверной валидации `layer.effect` нет — см. "`shared/` живёт внутри `frontend/`" в CLAUDE.md.

**Типы эффектов:**

- **Stateless** — только метод `draw()`. Чистая функция `(AudioData, ctx) → void`.

**Параметры эффекта:** если в записи реестра есть поле `params` со схемой — UI автоматически генерирует слайдеры/переключатели/колорпикеры. Ничего руками не надо.

---

## AudioData — что приходит в эффект

Общий интерфейс из `frontend/src/visualizer/shared/audioData.ts`. ~40 полей, ключевые:

```
frequencies[...]   — FFT по bin-ам, 0–1; сырой спектр
octaveBands[30]    — 30 полос 1/3 октавы, 20 Hz – 20 kHz; основной спектр для новых музыкальных эффектов
rawOctaveBands[30] — те же полосы, но raw (sensitivity=1, без сглаживания) — для порогов crossing-детекторов
waveform[256]      — осциллограмма, -1…1
bass, mid, treble  — частотные полосы 0–1
subBass            — 20–60 Hz (удар бочки)
presence           — 2–5 kHz (вокал, гитара)
air                — 10+ kHz (тарелки)
spectralCentroid   — центр тяжести спектра
spectralFlux       — скорость изменения спектра
spectralRolloff    — порог 85% энергии спектра, 0–1 (+ spectralRolloffHz в Hz)
energy             — RMS громкость
energySmoothed     — медленный RMS (~200 ms)
crossings          — Array<{active, level}>, по одному элементу на project-level crossing-детектор
```

> ⚠️ Глобальный beat-детектор (`isBeat`/`bpm`/`beatStrength`/`beatPhase`/`timeSinceLastBeat`/
> `beatConfidence`/`tempoStability`) **полностью удалён** из `AudioData` — этих полей больше нет.
> Его функционально заменяет система **crossing-детекторов** (project-level, настраиваемая полоса
> частот + порог + гистерезис + удержание, см. `docs/CURRENT_FUNCTIONALITY.md` §19). Слой
> подписывается на детектор(ы) через `crossingSources: number[]`.

- `octaveBands` и `frequencies` приходят в каждый эффект одновременно.
- Для новых спектральных эффектов по умолчанию используй `octaveBands`.
- `frequencies` оставляй только там, где реально нужна детализация по FFT-bin-ам.
- `layerSensitivity`, `layerSmoothing` и `spectrumCommon` / `effectSpectrumCommon` применяются в общем preprocessing до вызова `draw()`.

---

## Шрифты — тонкости

### Frontend (main thread + Worker)

Загружаются через `FontFace` API:
```typescript
const font = new FontFace(familyName, `url(${url})`);
await font.load();
document.fonts.add(font);   // main thread
self.fonts.add(font);       // worker
```

**Google Fonts:** CSS возвращает несколько `@font-face` блоков (кириллица, латиница и т.д.). Нужно всегда брать блок `/* latin */` через `parseWoff2Url()` — иначе неправильные глифы.

### Сервер

```typescript
// ПРАВИЛЬНО:
GlobalFonts.register(buffer, familyName);

// НЕПРАВИЛЬНО (метод не существует в установленной версии):
GlobalFonts.registerFromData(buffer, { family: familyName });
```


---

## Слои — поля и типы

Полная актуальная таблица полей по каждому типу — `docs/CURRENT_FUNCTIONALITY.md` §3. Здесь —
только ориентир для быстрого старта.

Тип генератора слоя (какой из 7: `effect`/`spectrum`/`shape`/`text`/`image`/`subtitles`/`3d`)
хранится в `layer.modules[0].type`, читается через `resolveGeneratorType(layer)` — поля
`layerType` на `Layer` больше нет.

### Общие для всех слоёв

`id`, `visible`, `blendMode` (`source-over`/`screen`/`lighter`/`multiply`), `transform` (rotation, mirrorX/Y, offsetX/Y, scale, scaleX, scaleY), `cropLeft/Right/Top/Bottom` (0–1). `opacity` — **не**
плоское поле `Layer` (см. ниже).

Кроме этого у каждого слоя есть `processors[]` — переставляемая, включаемая/выключаемая по шагам,
**пустая по умолчанию** цепочка пост-обработки. 5 фиксированных типов шага: `crop`/`pulse`/`warp`/
`transform`/`layerMotion`. Плюс произвольное число `'plugin'`-инстансов, каждый со своим `kind` и
собственными `params` — среди встроенных: `opacity`, `blur`, `colorGrade` (`brightness`/`contrast`/
`saturation`/`hueRotateDeg`/`grayscale`/`sepia`/`invert` — старое комбинированное поле `postFx` не
существует, разделено на `blur`+`colorGrade`), `glitch`, `vhs`, `vignette` и ещё около десятка
(`BUILTIN_PROCESSOR_REGISTRY`), плюс AI-сгенерированные `kind: 'aiCustom'` шаги (см.
`docs/CURRENT_FUNCTIONALITY.md` §22). У нетронутого слоя `processors` пуст — ничего из этого не
выполняется, пока не добавлено явно через "+" в UI. См. `docs/LAYERS_CONCEPT.ru.md` для объяснения
на пользовательском языке и `CLAUDE.md` → "Module-chain migration" для технических деталей.

### Effect layer (генератор `'effect'`)

`effect` (EffectName), `palette` (имя), `customPalette` (hex[]).

### Spectrum layer (генератор `'spectrum'`)

`spectrumStyle` (SpectrumStyle), `spectrumCommon`, `spectrumParams`.

### Image layer (генератор `'image'`)

Поля собраны в `imageParams`: `imageDataUrl` (либо base64, либо `/api/projects/:id/images/:file`,
сервер резолвит сам), `imageName`, `fit` (`contain`/`cover`/`fill`/`none`). `pulse`/`pulseIntensity`
остаются плоскими полями `Layer` (это значения общего шага `pulse` цепочки, не часть `imageParams`).

### Text layer (генератор `'text'`)

`text` остаётся плоским полем. Стилевые поля собраны в `textParams`: `fontFamily`, `fontSize`
(в «1080p-единицах»), `fontWeight`, `fontStyle`, `textColor`, `textDecoration`,
`textStrokeEnabled`, `textStrokeColor`, `textStrokeOpacity`, `textStrokeWidth`, `textAlign`.
`pulse`/`pulseIntensity` — плоские поля `Layer` (значения общего шага `pulse` цепочки).

### Subtitles layer (генератор `'subtitles'`)

Переиспользует `textParams`/`textFrame` текстового слоя. Свои поля: `cues` (тайминг-строки),
`subtitleSource` (`manual`/`import`/`auto`).

### Shape layer (генератор `'shape'`)

Все поля собраны в один `shapeParams` (плоский объект, без вложенных `shapeStyle`/
`shapeGeometry`/`shapeRepeat`/`shapeAudio` — та вложенная структура была до миграции):
render mode, цвета, непрозрачности, толщина, `width`/`height`/`cornerRadius`/`sides`/`lineCap`,
`repeatCount`/`layout`/`gapX`/`gapY`/`radialRadius`/`radialStartAngle`, `pulseMode`/`pulseAmount`.
`shapeKind` остаётся отдельным плоским полем `Layer` (дискриминатор формы). Пульсация фигуры —
своя, встроенная в `shapeParams.pulseMode`, а не через общий шаг `pulse` цепочки (shape-слои из
него исключены).

### 3D layer (генератор `'3d'`)

`threeDEffect` (ThreeDEffectName), `threeDParams`.

---

## API

Полный и актуальный список плагинов/эндпоинтов — `docs/CURRENT_FUNCTIONALITY.md` §9. Здесь только
самые частые для быстрого старта:

### Auth (`/api/auth/*`)

`POST /register`, `POST /login`, `POST /logout`, `POST /refresh`, `GET /me`

Cookie-based (httpOnly refresh token + short-lived access token в теле ответа).

### Projects (`/api/projects/*`, требуют auth)

`GET /`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/audio`. Публичные demo-проекты
живут отдельно, под `/api/demo-projects/*` (`GET /`, без auth), не под `/api/projects/demo`.

Ограничения:
- `POST /api/projects` возвращает `429` + `errorCode: STORAGE_QUOTA_EXCEEDED`, если превышен лимит хранилища пользователя (`MAX_STORAGE_BYTES_PER_USER`). Ограничения на количество проектов нет.

### Прочее

`GET /api/config` — список палитр (эффекты/спектр-стили фронтенд читает из своего бандла напрямую, в ответе их больше нет)
`GET /api/health` — `{ ok: true }`

Начиная с 2026-07-12 добавились новые плагины, которых нет в списке выше: `/api/ai-effects/*`
(генерация эффектов промптом, см. `docs/CURRENT_FUNCTIONALITY.md` §22), `/api/ai-story/*`
(шелфирован), `/api/announcements/*`, `/api/favorites/*`, `/api/client-errors/*` — детали в §9 того
же документа, здесь не дублируются.

---

## Сомнительные решения — разбор

Ниже перечислены места, которые при беглом прочтении кода кажутся странными, но имеют причину.



**Выглядит как:** излишняя многословность — можно было сделать `{ ...l }`.

**Причина:** это намеренная защита от инъекции мусора из пользовательского JSON. `typeof l.field === 'string' ? l.field : 'default'` — реальная валидация с fallback без exceptions. Если убрать и сделать spread, сломанный или злонамеренный payload может передать на рендеринг что угодно.

**Побочный эффект:** новые поля нужно добавлять сюда явно. Это ловушка для разработчика — см. раздел «7 мест» выше.

---

### 2. Три (четыре) независимые копии рендер-логики


**Выглядит как:** нарушение DRY, потенциальный рассинхрон.

**Причина:** Canvas API в этих контекстах принципиально разные (`CanvasRenderingContext2D` / `OffscreenCanvasRenderingContext2D` / `SKRSContext2D`). Полная абстракция над всеми тремя привела бы к сложной фабрике или огромному количеству conditional code. Текущее решение — явный код в каждом контексте с минимальным shared кодом в `frontend/src/visualizer/shared/renderUtils.ts`.

**Риск:** при изменении логики рендеринга нужно синхронизировать вручную. Если в одном контексте появился фикс, в остальных его тоже надо применить.

---

### 3. Pulse + crop: отдельный pre-baked canvas

**Где:** логика пульсации с crop во всех рендер-контекстах

**Выглядит как:** оверинжиниринг — рисуем слой дважды?

**Причина:** CSS-трансформации (scale при pulse) и clip-path (crop) плохо компонуются в Canvas 2D API. При совместном применении появляются визуальные артефакты (обрезка выходит за пределы). Решение — предварительно рендерить элемент на OffscreenCanvas без масштаба, а потом применять scale уже к готовому битмапу.

---

### 4. Per-layer кэш предыдущего AudioData для сглаживания

**Где:** рендер-контексты, логика `layerSmoothing` / `layerSensitivity`

**Выглядит как:** глобальный state в render loop — тяжело тестировать.

**Причина:** `layerSmoothing` позволяет каждому слою сглаживать аудиосигнал независимо. Для сглаживания нужно помнить предыдущее значение. Альтернатива (глобальное сглаживание для всех слоёв) была бы менее гибкой.

---

### 5. `imageDataUrl` — и base64 и URL одновременно


**Выглядит как:** поле должно содержать одно — либо data URL, либо путь к файлу, но не оба.

**Причина:** исторически изображения сохранялись как base64 inline в настройках проекта. Потом появился серверный Upload API. Чтобы не ломать старые проекты, поле осталось одним, а `routes.ts` → `resolveProjectImagePath()` в runtime определяет, что это такое, и конвертирует.

---

### 6. `App.tsx` — всё ещё крупный orchestrator (~1300 строк)

**Где:** `frontend/src/App.tsx`

**Выглядит как:** всё ещё высокий уровень связности, но уже не "всё в одном".

**Статус на май 2026:** из `App.tsx` уже вынесены:
- `useVisualHistory` — debounced snapshots, `isDirty`, `undo/redo`, reset после внешней загрузки состояния
- `layers/layerFactories.ts` — фабрики `createDefaultEffectLayer` и `createLayerByType` (включая `shape`)

**Причина остаточной сложности:** аудио/рендер/UI по-прежнему сильно связаны по времени и side effects. Следующий безопасный шаг — выделять группами (routing/project loading, autosave/history, layer mutations), не ломая синхронизацию с worker и audio engine.

---

### 7. `GlobalFonts.register` вместо `registerFromData`


**Выглядит как:** нестандартный API.


---

## Текущий статус (август 2026)

### Готово

- Регистрация / вход / верификация email / сброс пароля / удаление аккаунта
- Слои: `effect`, `spectrum`, `shape`, `text`, `image`, `subtitles`, `3d` (7 типов) — с трансформами, обрезкой, blend mode (где применимо), плюс переставляемая, пустая по умолчанию цепочка пост-обработки (`processors[]`, см. `docs/LAYERS_CONCEPT.ru.md`)
- В реестре **76** эффектов (`frontend/src/visualizer/shared/effects/registry.ts`); для обычного пользователя в пикере **71** (без `adminOnly`); 11 стилей спектра (1 скрыт из пикера — `crossingDetector`); 6 встроенных палитр + custom palette
- 4 темы UI, 2 языка (EN/RU, 1119/1120 ключей в `i18n/index.tsx`)
- Undo/Redo (50 шагов), autosave, drag-and-drop сортировка слоёв
- Hotkeys: Space, F, R, Ctrl+Z/Y/Shift+Z, Ctrl+D, Delete, стрелки, Ctrl+S (полный список — `docs/CURRENT_FUNCTIONALITY.md` §10)
- Параметры конкретных эффектов через `params`-схему в реестре (UI генерируется автоматически)
- MP4 в локальном экспорте (WebCodecs, `mp4-muxer`) — не только WebM
- AI Effects: генерация эффекта/шага пост-обработки промптом в редакторе слоя + отдельная вкладка Quick Create (см. `docs/CURRENT_FUNCTIONALITY.md` §22)

### Не реализовано (приоритетное)

- CI-friendly e2e/regression-контур (текущий `test:e2e` остаётся ad-hoc)
- Обязательные `lint` / `typecheck` команды в качестве quality gate
- Empty state + онбординг туториал
- Визуальное выделение export range поверх timeline UI
- Docker/compose для воспроизводимого локального/staging запуска

---

## Деплой


- Минимум: 4 vCPU, 8 GB RAM
- Комфортно: 8 vCPU, 16 GB RAM
- Рекомендация: Hetzner CPX41 (~€29/мес)
- Рендер полностью клиентский (браузер пользователя, WebCodecs) — сайзинг сервера не завязан на
  параллельные рендер-job'ы, только на API/БД/раздачу статики и файлов

**Чеклист:**

1. SQLite-файл на персистентном томе
3. Env vars: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ALLOWED_ORIGINS`, `SMTP_*`
4. Nginx reverse proxy + SSL
5. PM2 или systemd для перезапуска
6. Бэкап SQLite файла (cron)

---

## Частые вопросы



**`GlobalFonts.registerFromData` не работает?**
→ Метода нет в установленной версии. Использовать `GlobalFonts.register(Buffer, familyName)`.

---

## Дополнение: роли и админ-панель


Быстрый вход:
- Документация: `docs/ADMIN_ROLES_AND_BANS.md`
- Backend: `backend/src/admin/routes.ts`, `backend/src/auth/middleware.ts`, `backend/src/auth/routes.ts`
- Frontend: маршрут **`/admin`** (`frontend/src/pages/AdminPage.tsx`, `frontend/src/pages/app/AdminUsersTab.tsx` и др.) — не вкладка внутри `/app`
