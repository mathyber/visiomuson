# Visiomuson — Developer Onboarding

> Актуально на: **май 2026**. Основано на анализе исходного кода + документов в `docs/`.

---

## Что это за проект

**Visiomuson** — веб-приложение для создания аудиореактивной визуализации и экспорта видеороликов. Пользователь загружает аудиофайл (или использует микрофон/экранный звук), добавляет слои (эффекты, изображения, текст, фигуры), настраивает внешний вид и экспортирует результат как видео.

Технически это — **SPA + Fastify API**, с тремя независимыми контекстами рендеринга, которые должны давать идентичный визуальный результат.

---

## Стек

| Слой | Технологии |
|---|---|
| Frontend | React 19 + TypeScript, Vite |
| Backend | Node.js, Fastify, SQLite (Drizzle ORM) |
| Рендеринг | `@napi-rs/canvas` (Skia) + FFmpeg на сервере; WebCodecs + `webm-muxer` локально |
| Shared | Эффекты и аудиоанализ — общий код для frontend и backend |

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
│   ├── i18n/index.tsx             # ~540 ключей, EN + RU (одинаковый набор)
│   ├── layers/layerFactories.ts   # Фабрики слоёв (effect/image/text/shape)
│   ├── offline/OfflineRenderWorker.ts  # WebCodecs экспорт
│   ├── pages/                     # Страницы роутера (`/app` — `app/tabs.ts`: projects, my-audio, renders, profile; `/admin` — отдельно)
│   ├── render/exportOptions.ts    # Типы и битрейты export/record
│   ├── visualizer/
│   │   ├── VisualizerEngine.ts    # RAF рендеринг (main thread)
│   │   ├── VisualizerWorker.ts    # Web Worker рендеринг (запись)
│   │   └── fontLoader.ts          # Ленивая загрузка шрифтов
│   └── public/fonts/              # Встроенные .woff2 файлы
│
├── backend/src/
│   ├── index.ts                   # Fastify, регистрация роутов
│   ├── auth/                      # JWT, хэши паролей, верификация email
│   ├── db/schema.ts               # Drizzle ORM схема (users, projects, renderJobs)
│   ├── projects/                  # CRUD проектов
│   └── render/
│       ├── types.ts               # Серверный Layer интерфейс
│       ├── routes.ts              # HTTP handlers + parseSettings() ← ЛОВУШКА
│       ├── renderer.ts            # Skia рендеринг кадров
│       ├── analyzer.ts            # FFT анализ аудио на сервере
│       ├── workerService.ts       # DB-очередь и оркестрация render jobs
│       ├── worker.ts              # Выполнение рендера (Skia + FFmpeg)
│       └── fonts.ts               # Регистрация шрифтов (GlobalFonts)
│
└── shared/
    ├── effects/
    │   ├── registry.ts            # Единый реестр всех эффектов
    │   ├── BaseEffect.ts          # Базовый класс эффекта
    │   └── *.ts                   # конкретные эффекты из общего реестра
    ├── audioAnalysis.ts           # FFT, beat detection (используется и фронтом и сервером)
    └── audioData.ts               # Интерфейс AudioData (40+ полей)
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
npm run dev:backend:worker # backend render worker

# Production
npm run build:all
npm --prefix backend run migrate
npm run start             # backend web + backend render worker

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

## Render Runtime Architecture (2026-04-07)

Server export now runs as **split services**:

- `backend web`:
  - принимает `POST /api/render` и пишет job в `render_jobs` со статусом `queued`
  - отдаёт статус/список jobs/скачивание
  - не выполняет тяжёлый рендер
- `backend render worker` (`backend/src/render/workerService.ts`):
  - читает очередь из БД
  - берёт `queued` jobs, переводит в `processing`
  - запускает рендер в child-process
  - пишет `progress/status/error/outputPath` в БД

Это убирает зависимость от in-memory queue в web-процессе и делает jobs восстанавливаемыми после перезапуска.

---

## Server Render Preflight (2026-04-09)

Перед постановкой server export в очередь теперь выполняется **preflight-проверка**. Её цель — не допускать конфигурации, которые с высокой вероятностью уронят render child по памяти/нагрузке и закончатся retry/quarantine.

### Что делает preflight

1. **Frontend**
   - получает публичные `renderPreflight` capabilities через `GET /api/config`
   - показывает warning в блоке экспорта ещё до клика
   - не использует preflight как жёсткий стоп: это advisory-подсказка до отправки запроса

2. **Backend**
   - после загрузки multipart-а сам определяет длительность аудио через `ffmpeg -i`
   - если в export заданы `От` / `До`, сначала нормализует диапазон через `shared/renderRange.ts`, затем считает preflight и итоговую длительность уже по выбранному куску
   - считает тот же preflight на сервере (результат сейчас **не используется** для отказа в постановке job — см. комментарий в `routes.ts`: preflight advisory)
   - жёсткие ограничения (разрешение, FPS, битрейт и т.д.) берутся из активной render policy и из `parseSettings()` при `POST /api/render`; отдельного кода `RENDER_PREFLIGHT_BLOCKED` нет

### Где лежит логика

- Общая формула и типы: `shared/renderPreflight.ts`
- Выбор server tier по ресурсам/override: `backend/src/render/preflightCapabilities.ts`
- Публичная отдача capabilities: `backend/src/index.ts` → `GET /api/config`
- Финальная проверка перед `db.insert(renderJobs)`: `backend/src/render/routes.ts`
- UI warning/блокировка кнопки: `frontend/src/components/ExportPanel.tsx`

### Как считается "тяжесть" экспорта

Preflight **не пытается точно предсказать usage RAM/CPU**. Вместо этого он считает консервативный `complexityScore`:

```ts
complexityScore =
  durationSec *
  fps *
  width *
  height *
  qualityMultiplier *
  layerMultiplier *
  statefulEffectPenalty
  / 1_000_000_000
```

Где:

- `durationSec` — длительность аудио или выбранного export range, если заданы `От` / `До`
- `fps` — выбранный FPS
- `width * height` — целевое разрешение
- `qualityMultiplier`:
  - `high` / `auto` → `1`
  - `ultra` → `4`
  Причина: server renderer в `ultra` включает supersampling `x2` по ширине и высоте, то есть фактически в `4` раза больше пикселей.
- `layerMultiplier` — штраф за большое число видимых слоёв сверх базового порога
- `statefulEffectPenalty` — дополнительный множитель, если есть stateful effects (`fire`, `colorsmoke`, `tunnelribbons`, и т.п.), потому что они дороже по warmup/state handling

Отдельно есть правило для `120 fps`:

- возможность `120 fps` определяется активной render policy (`maxRenderFps` и `allow120FpsHint`)
- preflight может показывать warning для тяжёлых комбинаций, но это не отдельный backend-stop

### Что такое server tier

Preflight не раскрывает наружу реальные параметры машины. Вместо этого backend переводит реальный сервер в один из **укрупнённых tier**:

- `baseline`
- `standard`
- `high`

Каждому tier соответствует набор безопасных лимитов:

- разрешён ли `120 fps` (policy hint)
- какой `maxRecommendedFps`
- при каком `complexityScore` начинать warning
- какие рекомендации действуют для `120 fps`

По умолчанию tier определяется из ресурсов машины (`os.totalmem()`, `availableParallelism()`), но в production его можно зафиксировать через env:

```bash
RENDER_PREFLIGHT_TIER=baseline|standard|high
```

Это нужно, чтобы:

- не светить наружу реальный объём RAM/CPU
- не привязывать публичный контракт к конкретному железу
- при необходимости держать политику консервативнее реальных ресурсов

### Почему capabilities можно отдавать клиенту

Клиент получает только **policy-level limits**, а не hardware telemetry. Из `GET /api/config` нельзя узнать:

- сколько у сервера RAM
- сколько CPU/ядер
- текущую загрузку
- лимиты контейнера/cgroup

Можно узнать только то, какие render-конфигурации приложение **разрешает** или **не рекомендует**. Это безопасный контракт уровня продукта, а не уровня инфраструктуры.

### Важное ограничение

Preflight — это **эвристика для UX-подсказок** на клиенте и зеркальный расчёт на сервере; в текущей политике сервер **не отклоняет** job только из‑за уровня `blocked` в preflight (см. `backend/src/render/routes.ts` после вызова `evaluateServerRenderPreflight`). Это не математическая гарантия. Даже после успешного старта render job может упасть из-за:

- общего давления по памяти от нескольких параллельных job
- рестарта worker-процесса
- внешних лимитов хостинга
- багов в FFmpeg / child-process / renderer

Но после введения preflight система должна гораздо реже доходить до сценария:

`retry -> retry -> SIGKILL -> QUARANTINED_MAX_RETRIES`

---

## Три контекста рендеринга

Это главный архитектурный факт проекта. Один и тот же кадр рендерится тремя разными способами — все три должны давать одинаковый результат:

| Контекст | Файл | Canvas API | Где запускается |
|---|---|---|---|
| **Live preview** | `frontend/src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` | RAF на main thread |
| **Локальная запись** | `frontend/src/visualizer/VisualizerWorker.ts` | `OffscreenCanvasRenderingContext2D` | Web Worker |
| **Серверный экспорт** | `backend/src/render/renderer.ts` | `SKRSContext2D` (@napi-rs/canvas) | Node.js процесс |

Есть ещё четвёртый — **`frontend/src/offline/OfflineRenderWorker.ts`** — WebCodecs экспорт (Chrome 94+, без сервера).

**Ключевое следствие:** если что-то работает в превью, но ломается в экспорте — искать нужно в `routes.ts` или `renderer.ts`. Если работает в браузере, но не на сервере — скорее всего шрифт не зарегистрирован.

---

## Критически важно: правило «7 мест» при добавлении поля в Layer

Это задокументировано в `CLAUDE.md` (корень проекта), здесь — суть.

Когда добавляешь новое поле в интерфейс `Layer`, его нужно прописать в **7 местах**. Пропуск любого из них — **молчаливая поломка**: поле теряется, ошибок нет.

```
[ ] frontend/src/api/client.ts              — Layer интерфейс (frontend source of truth)
[ ] backend/src/render/types.ts             — зеркальный Layer интерфейс
[ ] backend/src/render/routes.ts            — parseSettings() ← ГЛАВНАЯ ЛОВУШКА
[ ] frontend/src/visualizer/VisualizerEngine.ts    — использование в drawText/render
[ ] frontend/src/visualizer/VisualizerWorker.ts    — то же для Worker
[ ] backend/src/render/renderer.ts                 — то же для сервера
[ ] frontend/src/offline/OfflineRenderWorker.ts    — то же для WebCodecs
[ ] frontend/src/components/Sidebar.tsx     — UI (если поле пользовательское)
[ ] frontend/src/i18n/index.tsx             — переводы (если пользовательское)
```

### Почему `routes.ts` — главная ловушка

`parseSettings()` в `backend/src/render/routes.ts` **не делает spread** входящего JSON. Она реконструирует каждый объект слоя поле за полем вручную:

```typescript
// Пример из routes.ts:
if (l.layerType === 'text') {
  return {
    ...base,
    text: typeof l.text === 'string' ? l.text : '',
    fontFamily: typeof l.fontFamily === 'string' ? l.fontFamily : 'Arial',
    // ... каждое поле ЯВНО
  };
}
```

Это намеренная защитная санитизация входных данных (валидация типов без cast). Но цена — любое поле, не упомянутое здесь явно, **исчезает бесследно** до того, как попадёт в рендерер. Никакого предупреждения нет.

---

## Система эффектов

**Единственный источник правды:** `shared/effects/registry.ts`

Чтобы добавить новый эффект, достаточно:
1. Создать `shared/effects/MyEffect.ts` (наследник `BaseEffect`)
2. Добавить одну запись в `EFFECT_REGISTRY` в `registry.ts`

Всё остальное (типы, UI, backend-валидация, список в `/api/config`) вытекает автоматически.

**Типы эффектов:**

- **Stateless** — только метод `draw()`. Чистая функция `(AudioData, ctx) → void`.
- **Stateful** — плюс методы `tick()`, `getState()`, `setState()`. Нужны для частиц и персистентных анимаций. Сервер использует их для предварительной симуляции, чтобы не было "швов" между чанками рендера.

**Параметры эффекта:** если в записи реестра есть поле `params` со схемой — UI автоматически генерирует слайдеры/переключатели/колорпикеры. Ничего руками не надо.

---

## AudioData — что приходит в эффект

Общий интерфейс из `shared/audioData.ts`. ~40 полей, ключевые:

```
frequencies[...]   — FFT по bin-ам, 0–1; сырой спектр
octaveBands[30]    — 30 полос 1/3 октавы, 20 Hz – 20 kHz; основной спектр для новых музыкальных эффектов
waveform[256]      — осциллограмма, -1…1
bass, mid, treble  — частотные полосы 0–1
subBass            — 20–60 Hz (удар бочки)
presence           — 2–5 kHz (вокал, гитара)
spectralCentroid   — центр тяжести спектра
spectralFlux       — скорость изменения спектра
energy             — RMS громкость
energySmoothed     — медленный RMS (~200 ms)
isBeat             — boolean (обнаружен удар)
bpm                — BPM (приблизительный)
beatStrength       — сила удара 0–1
beatPhase          — фаза внутри удара 0–1
timeSinceLastBeat  — ms с последнего удара
```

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

Регистрация — в `backend/src/render/fonts.ts` → `preloadFonts()`.

---

## Слои — поля и типы

### Общие для всех слоёв

`id`, `visible`, `opacity` (0–1), `blendMode` (`source-over`/`screen`/`lighter`/`multiply`), `transform` (rotation, mirrorX/Y, offsetX/Y, scale, scaleX, scaleY), `cropLeft/Right/Top/Bottom` (0–1).

### Effect layer (`layerType: 'effect'`)

`effect` (EffectName), `palette` (имя), `customPalette` (hex[]).

### Image layer (`layerType: 'image'`)

`imageDataUrl` — либо base64, либо `/api/projects/:id/images/:file` (сервер резолвит сам).
`imageName`, `fit` (`contain`/`cover`/`fill`/`none`), `pulse` (boolean), `pulseIntensity`.

### Text layer (`layerType: 'text'`)

`text`, `fontFamily`, `fontSize` (в «1080p-единицах»), `fontWeight`, `fontStyle`, `textColor`, `textDecoration`, `textStrokeEnabled`, `textStrokeColor`, `textStrokeOpacity`, `textStrokeWidth`, `textAlign`, `pulse`, `pulseIntensity`.

### Shape layer (`layerType: 'shape'`)

`shapeKind`, `shapeStyle` (render mode, цвета, непрозрачности, толщина), `shapeGeometry` (width/height/cornerRadius/sides/lineCap), `shapeRepeat` (single/repeat + grid/radial + параметры распределения), `shapeAudio` (`pulseMode`, `pulseAmount`).

---

## API

### Auth (`/api/auth/*`)

`POST /register`, `POST /login`, `POST /logout`, `POST /refresh`, `GET /me`

Cookie-based (httpOnly refresh token + short-lived access token в теле ответа).

### Projects (`/api/projects/*`, требуют auth)

`GET /`, `POST /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/audio`, `GET /demo` (без auth)

Ограничения:
- `POST /api/projects` возвращает `429` + `errorCode: PROJECT_QUOTA_EXCEEDED`, если достигнут лимит `MAX_PROJECTS_PER_USER`.

### Render (`/api/render/*`)

`POST /` — создать задание (multipart: `audio`, `settings`, optional `projectId`)
`GET /` — список render jobs пользователя (включая `projectName`, `thumbnailUrl`, `outputExpiresAt`, `errorCode`, `retryCount`)
`GET /:jobId` — статус (`queued`/`processing`/`done`/`error`/`cancelled`, прогресс 0–100%, `errorCode`, `retryCount`)
`GET /:jobId/download` — скачать MP4
`GET /:jobId/thumbnail` — скачать миниатюру рендера (jpeg)
`DELETE /:jobId/output` — удалить только output-файл (job остаётся в истории)
`DELETE /:jobId` — отменить queued/processing job

Ограничения и надежность:
- `POST /api/render` возвращает `429` с:
  - `errorCode: RENDER_QUEUE_LIMIT_EXCEEDED` при превышении queued-лимита
  - `errorCode: RENDER_ACTIVE_LIMIT_EXCEEDED` при превышении active-лимита
- На уровне воркера включены retry + quarantine:
  - число повторов: `MAX_RENDER_RETRIES`
  - после исчерпания попыток job переводится в `error` с `errorCode: QUARANTINED_MAX_RETRIES`
- Для клиента теперь доступны операционные коды ошибок (например, `RENDER_FFMPEG_FAILED`, `RENDER_OOM`, `USER_CANCELLED`).

### Прочее

`GET /api/config` — список палитр и эффектов
`GET /api/health` — `{ ok: true }`
`GET /api/readiness` — readiness-проверки (DB, writable dirs, ffmpeg, worker heartbeat)

---

## Сомнительные решения — разбор

Ниже перечислены места, которые при беглом прочтении кода кажутся странными, но имеют причину.

### 1. `parseSettings()` реконструирует каждое поле вручную

**Где:** `backend/src/render/routes.ts`

**Выглядит как:** излишняя многословность — можно было сделать `{ ...l }`.

**Причина:** это намеренная защита от инъекции мусора из пользовательского JSON. `typeof l.field === 'string' ? l.field : 'default'` — реальная валидация с fallback без exceptions. Если убрать и сделать spread, сломанный или злонамеренный payload может передать на рендеринг что угодно.

**Побочный эффект:** новые поля нужно добавлять сюда явно. Это ловушка для разработчика — см. раздел «7 мест» выше.

---

### 2. Три (четыре) независимые копии рендер-логики

**Где:** `VisualizerEngine`, `VisualizerWorker`, `OfflineRenderWorker`, `renderer.ts`

**Выглядит как:** нарушение DRY, потенциальный рассинхрон.

**Причина:** Canvas API в этих контекстах принципиально разные (`CanvasRenderingContext2D` / `OffscreenCanvasRenderingContext2D` / `SKRSContext2D`). Полная абстракция над всеми тремя привела бы к сложной фабрике или огромному количеству conditional code. Текущее решение — явный код в каждом контексте с минимальным shared кодом в `shared/renderUtils.ts`.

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

**Где:** `Layer.imageDataUrl` в типах, обработка в `renderer.ts`

**Выглядит как:** поле должно содержать одно — либо data URL, либо путь к файлу, но не оба.

**Причина:** исторически изображения сохранялись как base64 inline в настройках проекта. Потом появился серверный Upload API. Чтобы не ломать старые проекты, поле осталось одним, а `routes.ts` → `resolveProjectImagePath()` в runtime определяет, что это такое, и конвертирует.

---

### 6. `App.tsx` — всё ещё крупный orchestrator (~1300 строк)

**Где:** `frontend/src/App.tsx`

**Выглядит как:** всё ещё высокий уровень связности, но уже не "всё в одном".

**Статус на май 2026:** из `App.tsx` уже вынесены:
- `useRenderAndRecording` — серверный экспорт, локальный export, recording toggle и сборка `renderSettings`
- `shared/renderRange.ts` — общая нормализация optional `От` / `До` для local/server export
- `useVisualHistory` — debounced snapshots, `isDirty`, `undo/redo`, reset после внешней загрузки состояния
- `render/exportOptions.ts` — типы `ExportResolution`/`RecordFps` и таблицы битрейтов/разрешений
- `layers/layerFactories.ts` — фабрики `createDefaultEffectLayer` и `createLayerByType` (включая `shape`)

**Причина остаточной сложности:** аудио/рендер/UI по-прежнему сильно связаны по времени и side effects. Следующий безопасный шаг — выделять группами (routing/project loading, autosave/history, layer mutations), не ломая синхронизацию с worker и audio engine.

---

### 7. `GlobalFonts.register` вместо `registerFromData`

**Где:** `backend/src/render/fonts.ts`

**Выглядит как:** нестандартный API.

**Причина:** `registerFromData` не существует в установленной версии `@napi-rs/canvas`. Это не ошибка — это единственный рабочий метод.

---

## Текущий статус (май 2026)

### Готово

- Регистрация / вход / верификация email / сброс пароля / удаление аккаунта
- Слои: `effect`, `image`, `text`, `shape`, `spectrum` — с трансформами, crop, blend mode (где применимо)
- В реестре **16** эффектов (`shared/effects/registry.ts`); для обычного пользователя в пикере **13** (без `adminOnly`: `testeffect`, `audiofields`, `renderdiagnostics`); 6 встроенных палитр + custom palette
- 4 темы UI, 2 языка (EN/RU, ~540 ключей в `i18n/index.tsx`)
- Живой превью (RAF), локальный WebM-экспорт (WebCodecs), серверный MP4-экспорт
- Optional partial render через поля `От` / `До` для local/server export; поддерживаются форматы секунд, `m:ss`, `h:mm:ss`
- Страница `/app?tab=renders`: история рендеров, скачивание, удаление файла, срок хранения
- Undo/Redo (50 шагов), autosave, drag-and-drop сортировка слоёв
- Hotkeys: Space, F, R, Ctrl+Z, Ctrl+S

### Не реализовано (приоритетное)

- CI-friendly e2e/regression-контур (текущий `test:e2e` остаётся ad-hoc)
- Обязательные `lint` / `typecheck` команды в качестве quality gate
- Empty state + онбординг туториал
- Параметры конкретных эффектов (сейчас зашиты в код)
- Визуальное выделение export range поверх timeline UI
- MP4 в локальном экспорте (для Safari/iOS)
- Docker/compose для воспроизводимого локального/staging запуска

### Отладочные эффекты в production

`testeffect` и `audiofields` видны в пикере эффектов. Их стоит скрыть за флагом `DEV_MODE` до релиза.

---

## Деплой

**Нагрузка:** CPU-bound (Skia + FFmpeg). GPU не помогает.

- Минимум: 4 vCPU, 8 GB RAM
- Комфортно: 8 vCPU, 16 GB RAM (3–4 параллельных рендера)
- Рекомендация: Hetzner CPX41 (~€29/мес)

**Чеклист:**

1. SQLite-файл на персистентном томе
2. `data/outputs/` очищается по TTL (24 часа после завершения рендера)
3. Env vars: `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ALLOWED_ORIGINS`, `SMTP_*`
4. Nginx reverse proxy + SSL
5. PM2 или systemd для перезапуска
6. Бэкап SQLite файла (cron)

---

## Частые вопросы

**Видео из сервера выглядит иначе, чем превью в браузере?**
→ Поле слоя, скорее всего, не добавлено в `parseSettings()` (`routes.ts`) — оно теряется до рендерера.

**Текст рендерится нормально в браузере, но на сервере — квадратики?**
→ Шрифт не зарегистрирован. Проверить `backend/src/render/fonts.ts` → `preloadFonts()`.

**Эффект со швами на стыке чанков при серверном рендере?**
→ Реализовать `tick()`, `getState()`, `setState()` и пометить `stateful: true` в реестре.

**Слой теряется при серверном экспорте, но виден в превью?**
→ Скорее всего не добавлено поле в `parseSettings()`. Реже — не используется в `renderer.ts`.

**`GlobalFonts.registerFromData` не работает?**
→ Метода нет в установленной версии. Использовать `GlobalFonts.register(Buffer, familyName)`.

---

## Дополнение: роли и админ-панель

В проекте добавлены базовые роли (`user`, `admin`), система банов (временный/навсегда) и admin API/UI для управления пользователями и render policy (сохранение + rollback 5 последних версий).

Быстрый вход:
- Документация: `docs/ADMIN_ROLES_AND_BANS.md`
- Backend: `backend/src/admin/routes.ts`, `backend/src/auth/middleware.ts`, `backend/src/auth/routes.ts`
- Frontend: маршрут **`/admin`** (`frontend/src/pages/AdminPage.tsx`, `frontend/src/pages/app/AdminUsersTab.tsx` и др.) — не вкладка внутри `/app`
