# Visiomuson — Полный список функционала (для тестирования)

> Документ описывает **текущее состояние** приложения на дату 2026-07-12.
> Используется как основа для регрессионного тестирования перед внесением новых изменений.

---

## 1. Общее описание

Visiomuson — веб-приложение для создания аудиореактивной визуализации и экспорта видео.

**Стек:**
- Frontend: React + TypeScript (Vite)
- Backend: Fastify + SQLite (drizzle-orm)
- Эффекты/спектры/рендер-утилиты живут в `frontend/src/visualizer/shared/` (не в отдельном `shared/` пакете) — бэкенд их не использует

**Контексты рендеринга (визуал должен совпадать между режимами):**
| Контекст | Файл |
|---|---|
| Live preview (RAF, main thread) | `frontend/src/visualizer/VisualizerEngine.ts` |
| Local WebCodecs export (also used for recording — audio-only capture piped into the same worker) | `frontend/src/offline/OfflineRenderWorker.ts` |

Оффлайн-рендер по-прежнему полностью клиентский — выделенного backend-эндпоинта для рендер-джобов больше нет.

---

## 2. UI — Компоненты и контролы

### 2.1 TopBar
- Название проекта (редактируемое)
- Кнопки: New, Save, Load
- Список проектов (dropdown с удалением)
- Кнопки auth: Login / Register / Logout
- Выбор темы: `standard`, `light`, `blue`, `ultra-black`
- Выбор языка: `EN` / `RU`
- Баннер demo-режима + кнопка "Save as my copy" для не-admin на `/demo-projects/:id`
- Кнопка `D+ / D-` для admin в TopBar: публикация/снятие проекта в каталоге `/demo-projects`
- Видимый storage-warning баннер для авторизованного пользователя при приближении/превышении лимита хранилища

### 2.2 Sidebar
**Источник аудио:**
- Загрузка файла (drag & drop и кнопка)
- Микрофон (toggle)
- Системный звук — Display Audio (toggle, только Chrome/Edge)
- Аудиофайлы теперь account-level ассеты (`userAudioAssets`) — один загруженный файл может быть переиспользован в нескольких проектах, а не привязан к одному проекту

**Воспроизведение:**
- Play / Pause
- Timeline seek bar
- Текущее время / общая длительность

**Мастер-аудио:**
- Sensitivity: 0–3 (по умолчанию 1)
- Smoothing: 0–1 (по умолчанию 0.8)
- Master Volume: 0–1.5
- Crossing detectors (project-level, до N штук): полоса частот (`freqMin`/`freqMax` по 30 октавным полосам), `threshold`, `hysteresis`, `holdFrames` — см. §19

**Визуальные настройки:**
- Background color picker
- Aspect ratio: `16:9`, `4:3`, `1:1`, `21:9`, `9:16`
- Глобальный transform canvas
- Timeline mode (project-level toggle) — см. §18

**Слои:**
- Панель слоёв с drag-and-drop сортировкой
- Добавление слоёв: Effect / Spectrum / Image / Text / Shape / Subtitles / 3D; шаблоны композиций слоёв (layer templates, admin-curated, см. §20)
- Редактирование каждого слоя

**Запись:**
- Кнопка Start/Stop recording
- Счётчик длительности (MM:SS)

### 2.3 PlayerBar
- Play / Pause
- Название трека
- Timeline seek
- Loop toggle
- Volume (0–1.5)
- Preview resolution selector
- Fullscreen
- Кнопка `?` (HotkeysModal)

### 2.4 CanvasArea
- Canvas visualizer
- Drag-over overlay ("Drop audio file here")
- LayerOverlay для интерактивного transform/crop активного слоя

### 2.5 HotkeysModal
- Таблица горячих клавиш (EN + RU), сгруппированная в разделы Playback / Edit / Project
- Закрытие: кнопка или `Escape`

### 2.6 AuthModal
- Вкладки Login / Register
- Валидация email и пароля (min 8 символов)

### 2.7 ExportPanel
- Настройки разрешения, FPS, качества
- Чекбокс "Remove watermark"
- Подсказка о блокировке запуска нового экспорта
- Preflight в UI носит предупредительный характер и не блокирует кнопку старта сам по себе

### 2.8 EffectPickerModal / VisualPickerModal
- Карточки эффектов из `getEffectNamesForRole(role)` (реестр читается фронтендом напрямую, `/api/config` эффекты не отдаёт): **42** зарегистрированных эффекта; в UI для обычного пользователя **39** карточек (без `adminOnly`), для admin — все 42; анимированное превью
- Карточки сгруппированы по категориям (`EffectCategory`): Spectrum & Waveform, Geometry & Patterns, Particles & Weather, Light & Lasers, Beat Flashes, Perspective, Overlays
- Спектры выбираются отдельно (**10** зарегистрированных стилей, один — `crossingDetector` — скрыт из пикера)
- Selector palette при создании
- Описание каждого эффекта

### 2.9 LayerOverlay
- Bounding box активного слоя
- Handles для crop (left, right, top, bottom)
- Drag-to-move
- Визуальный фидбэк в реальном времени

### 2.10 App `/app` tabs
- `Мои проекты` (`projects`)
- `My audio` / `Мои аудио` (`my-audio`, ключ `tabMyAudio`)
- `Профиль` (`profile`)

Админ-панель: отдельный маршрут **`/admin`** (только `role = admin`), не вкладка внутри `/app`.

- Компактные карточки: миниатюра слева, метаданные и действия справа
- Плейсхолдер с иконкой для рендеров без миниатюры
- Для активных: статус + progress bar
- Для готовых: Download + Delete file (через confirm modal)
- Показ оставшегося срока хранения файла
- Инфо-блок над списком: срок хранения, автообновление, предупреждение про удаление
- Автообновление списка (polling)

### 2.11 LayerTimeline

Отдельная панель тайм-лайна на уровне проекта (`timelineMode`, project setting) — см. §18.

### 2.12 Profile page (`/app?tab=profile`) — Storage block
- Отображение usage в процентах + progress bar
- Отображение суммарного объёма: `used / max`
- Детализация по категориям:
  - Project media (audio, images, project thumbnails)
  - Fonts (кастомные загруженные шрифты пользователя)
- Предупреждение near-limit и отдельное сообщение при exceeded
- Кнопка Export my data (`GET /api/auth/export-data`) — экспорт учётных данных

---

## 3. Слои — типы и поля

> Модель слоёв прошла миграцию на модульную архитектуру (см. `CLAUDE.md` → "Module-chain
> migration"). Ниже — актуальное состояние на дату этого документа; поле `layerType` **больше не
> существует**.

Тип генератора слоя (что именно рисует слой) хранится в `layer.modules[0].type` и читается через
`resolveGeneratorType(layer)` (`frontend/src/visualizer/shared/modules/resolveGeneratorType.ts`),
которая всегда возвращает одно из **7 значений**: `effect`, `spectrum`, `image`, `text`, `shape`,
`subtitles`, `3d`. `modules[0].params` при этом всегда пустой — собственные параметры генератора
по-прежнему лежат на плоских полях `Layer`, описанных ниже по каждому типу (только сам
дискриминатор типа переехал в `modules[0]`).

Отдельно от генератора у каждого слоя есть **цепочка пост-обработки** — `layer.processors[]`:
переставляемый и включаемый/выключаемый по шагам список из `crop`, `pulse`, `warp`, `transform`,
`layerMotion`, `postFx` (`LAYER_PROCESSOR_TYPES`, `frontend/src/api/client.ts`). Пока пользователь
не трогал порядок в UI (`ModuleChainList.tsx`), поле пустое и используется классический
фиксированный порядок: Обрезка → Пульсация → 3D-деформация → Трансформ → Движение → Пост-эффекты,
с автовключением каждого шага по тому, заданы ли у него значения (Трансформ и Движение включены
всегда). Сами значения каждого шага (`cropLeft`/`warp`/`pulseIntensity`/`postFx`/`transform`/
spin+swing+sway+panZoom) остаются на своих плоских полях `Layer`, как и раньше — `processors[]`
хранит только порядок и вкл/выкл, а не значения. Подробное объяснение простым языком — в
`docs/LAYERS_CONCEPT.ru.md`.

### 3.1 Общие поля (все слои)
| Поле | Тип | Диапазон |
|---|---|---|
| `id` | string | — |
| `modules` | `ModuleInstance[]?` | `modules[0].type` — дискриминатор генератора, см. выше |
| `processors` | `LayerProcessorInstance[]?` | порядок/вкл-выкл цепочки пост-обработки, см. выше |
| `visible` | boolean | — |
| `opacity` | number | 0–1 |
| `blendMode` | enum | `source-over`, `screen`, `lighter`, `multiply` |
| `transform` | EffectTransform | см. 3.9; применяется шагом `transform` цепочки |
| `postFx.blurPx` | number? | 0–64; применяется шагом `postFx` цепочки |
| `postFx.brightness` | number? | 0–3 (1 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.contrast` | number? | 0–3 (1 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.saturation` | number? | 0–3 (1 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.hueRotateDeg` | number? | -180–180 (0 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.grayscale` | number? | 0–1 (0 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.sepia` | number? | 0–1 (0 = нейтрально); применяется шагом `postFx` цепочки |
| `postFx.invert` | number? | 0–1 (0 = нейтрально); применяется шагом `postFx` цепочки |
| `warp` | LayerWarpData? | пер-слойное искажение; применяется шагом `warp` цепочки |
| `cropLeft` / `cropRight` / `cropTop` / `cropBottom` | number | 0–1; применяется шагом `crop` цепочки |
| `layerSensitivity` | number? | 0.2–3 (если не задан — используется глобальный) |
| `layerSmoothing` | number? | 0–0.99 (если не задан — используется глобальный) |
| `startTime` | number? | секунды от начала аудио, legacy single-range (игнорируется, если задан `segments`) |
| `endTime` | number? | секунды, legacy single-range (игнорируется, если задан `segments`) |
| `segments` | LayerTimeSegment[]? | несколько независимых интервалов видимости, см. §18 |

**Поля шага "Движение" (`layerMotion`) цепочки — общие для всех типов слоя:**
| Поле | Тип | Описание |
|---|---|---|
| `spin` / `spinSpeedDegPerSec` | boolean / number | непрерывное вращение вокруг центра слоя |
| `swing` / `swingAmplitudeDeg` / `swingSpeedHz` | boolean / number / number | маятниковое покачивание вращения (0–180°, 0.05–5 Hz) |
| `sway` / `swayAmplitudeX` / `swayAmplitudeY` / `swaySpeedHz` / `swayPhase` | boolean / number... | синусоидальное покачивание позиции по X/Y |
| `panZoom` / `panZoomZoomTo` / `panZoomX` / `panZoomY` / `panZoomSpeed` | boolean / number... | медленный зум+пан ("Ken Burns") по всему слою |

`transform` (шаг "Трансформ", §3.9) и `layerMotion` (шаг "Движение", таблица выше) — раньше были
одним общим шагом, посчитанным как одна матрица; сейчас это два независимых шага цепочки со своим
включением и порядком. Из-за этого при **одновременном** использовании ручного `transform`-сдвига
и активного `spin`/`swing`/`panZoom` результат зависит от их взаимного порядка в `processors[]` —
принятый и задокументированный компромисс ради настоящей переставляемости (подробности:
`applyLayerTransform`'s doc comment в `frontend/src/visualizer/shared/renderUtils.ts`).

### 3.2 Effect layer (`modules[0].type === 'effect'`)
| Поле | Тип |
|---|---|
| `effect` | EffectName (из `frontend/src/visualizer/shared/effects/registry.ts`, 42 записи) |
| `palette` | string |
| `customPalette` | string[] (hex) |
| `crossingSources` | number[]? — индексы crossing-детекторов, к которым привязан эффект |
| `effectSpectrumCommon` | SpectrumCommonSettings? — для эффектов с `usesSpectrum: true` |
| `effectParams` | Record<string, unknown> (параметры конкретного эффекта) |

### 3.3 Spectrum layer (`modules[0].type === 'spectrum'`)
| Поле | Тип |
|---|---|
| `spectrumStyle` | SpectrumStyle (из `frontend/src/visualizer/shared/spectrum/registry.ts`) |
| `spectrumCommon` | SpectrumCommonSettings |
| `spectrumParams` | Record<string, unknown> |

### 3.4 Image layer (`modules[0].type === 'image'`)

Собственные поля отображения/анимации собраны в `imageParams` (params-bag, миграция фазы 4b) —
`imageDataUrl`/`imageName`/`isAnimatedGif`/`fit` больше не лежат прямо на `Layer`.

| Поле | Тип | Описание |
|---|---|---|
| `imageParams.imageDataUrl` | string | data URL (base64) или `/api/projects/:id/images/:file` |
| `imageParams.imageName` | string | имя файла |
| `imageParams.isAnimatedGif` | boolean | — |
| `imageParams.fit` | enum | `contain`, `cover`, `fill`, `none` |
| `imageClipMaskEnabled` | boolean | вкл/выкл clip-маску |
| `imageClipShapeKind` | ShapeKind | форма маски (та же модель, что у shape-слоя) |
| `imageClipGeometry` / `imageClipStyle` / `imageClipRepeat` / `imageClipAudio` | как у shape-слоя | геометрия/стиль/повтор/аудио-реакция маски (эти поля clip-маски остались плоскими, в params-bag миграцию не попали) |
| `imageClipPanX` / `imageClipPanY` | number | −1…1, панорамирование изображения под маской |
| `pulse` | boolean | пульсация с энергией; применяется общим шагом `pulse` цепочки |
| `pulseIntensity` | number | 0–1 |

Ограничения изображений:
- Макс. размер: 5 MB
- Автоматическое сжатие (WebP → PNG), несколько итераций
- Макс. разрешение после сжатия: 4096 → 1024px

### 3.5 Text layer (`modules[0].type === 'text'`)

Стилевые поля собраны в `textParams` (params-bag, миграция фазы 4a) — `fontFamily`/`fontSize`/…
больше не лежат прямо на `Layer`. Схема `textParams` общая для Text и Subtitles (§3.6).

| Поле | Тип | Описание |
|---|---|---|
| `text` | string | содержимое (остался плоским полем — это контент, а не стиль) |
| `textParams.fontFamily` | string | шрифт (Google Font или кастомный `af_`/`uf_`) |
| `textParams.fontSize` | number | в "1080p units" |
| `textParams.fontWeight` | enum | `normal`, `bold` |
| `textParams.fontStyle` | enum | `normal`, `italic` |
| `textParams.textColor` | string | hex |
| `textParams.textDecoration` | enum | `none`, `underline`, `line-through` |
| `textParams.textStrokeEnabled` | boolean | — |
| `textParams.textStrokeColor` | string | hex |
| `textParams.textStrokeOpacity` | number | 0–1 |
| `textParams.textStrokeWidth` | number | px в 1080p units |
| `textParams.textAlign` | enum | `left`, `center`, `right` |
| `textParams.textLineHeight` | number | множитель высоты строки, 1–3 (по умолчанию 1.25) |
| `textFrame` | `{x,y,w,h}`? | опциональный бокс раскладки текста (доли 0–1); без него — legacy full-canvas; остался плоским полем |
| `pulse` | boolean | пульсация с энергией; применяется общим шагом `pulse` цепочки |
| `pulseIntensity` | number | 0–1 |

### 3.6 Subtitles layer (`modules[0].type === 'subtitles'`)

Переиспользует `textParams` и `textFrame` текстового слоя (§3.5) — общий компонент
`TextStyleControls.tsx` рендерится для обоих типов.

| Поле | Тип | Описание |
|---|---|---|
| `cues` | SubtitleCue[]? | тайминг-строки, показываются по одной при пересечении playhead-ом их интервала; отсортированы по `startTime`, без пересечений. Каждая `SubtitleCue` может нести опциональный `words?: SubtitleWord[]` — тайминг по словам для караоке (см. ниже) |
| `subtitleSource` | `'manual' \| 'import' \| 'auto'` | ручной ввод, импорт из файла (SRT/VTT/LRC/ASS) или (в будущем) авто-детект |
| `karaokeEnabled` | boolean | включает построчную подсветку по словам для активной реплики; по умолчанию `false` |
| `karaokeHighlightColor` | string? | цвет "уже пропетых" слов при включенном karaoke; непропетые слова остаются в обычном `textParams.textColor` |

**Караоке (word-level highlighting).** Подсветка — по словам, дискретная (без плавной заливки
внутри слова): слово переключает цвет на `karaokeHighlightColor`, как только воспроизведение
доходит до его `startTime`, и остаётся подсвеченным до конца реплики. Источник тайминга по
словам, в порядке приоритета: явный `cue.words` (расставлен вручную в редакторе реплик — задаётся
только время начала каждого слова, конец каждого слова выводится как начало следующего) →
импортированный из файла → если ничего нет, тайминг вычисляется на лету равным распределением
длительности реплики по символам слов (`deriveEvenWordTiming`, `frontend/src/visualizer/shared/renderUtils.ts`),
никогда не сохраняется. Импорт понимает тайминг по словам из трёх готовых форматов, вдобавок к
обычным SRT/VTT: WebVTT со встроенными тайм-кодами `<чч:мм:сс.ммм>` между словами
(`frontend/src/layers/subtitleParse.ts`), "расширенный" LRC (`[мм:сс.мс]слово ...`,
`frontend/src/layers/lrcParse.ts`) и минимальный парсер ASS/SSA `\k`-тегов
(`frontend/src/layers/assParse.ts`, читает только `[Events]`/`Dialogue:`, без стилей/позиционирования).
Рендерится одной и той же `drawText` в обоих движках (`shared/renderUtils.ts`) — картинка в live
preview и в offline-экспорте совпадает.

### 3.7 Shape layer (`modules[0].type === 'shape'`)

Все поля собраны в `shapeParams` (params-bag, миграция фазы 3) — `shapeStyle`/`shapeGeometry`/
`shapeRepeat`/`shapeAudio` как отдельные вложенные объекты больше не существуют, все их поля
переехали плоским списком ключей внутрь одного `shapeParams`.

| Поле (внутри `shapeParams`) | Тип | Описание |
|---|---|---|
| `shapeKind` | enum | `rect`, `ellipse`, `line`, `polygon`, `heart`, `star` (остался отдельным полем `Layer`, не в `shapeParams` — это дискриминатор формы, не стиль) |
| `renderMode` | enum | `fill`, `stroke`, `fill+stroke` |
| `fillColor` | string | hex |
| `fillOpacity` | number | 0–1 |
| `strokeColor` | string | hex |
| `strokeOpacity` | number | 0–1 |
| `strokeWidth` | number | px в 1080p units |
| `strokeDash` | enum | `solid`, `dashed`, `dotted`, `dashDot` |
| `width` | number | в % от канваса |
| `height` | number | в % от канваса |
| `cornerRadius` | number | в % от минимальной стороны |
| `sides` | number | 3–12 (для polygon) |
| `lineCap` | enum | `butt`, `round`, `square` |
| `repeatCount` | number | 1–200 |
| `layout` | enum | `grid`, `radial` |
| `gapX` / `gapY` | number | шаг сетки, % |
| `radialRadius` | number | радиус, % |
| `radialStartAngle` | number | угол в градусах |
| `pulseMode` | enum | `none`, `scale`, `strokeWidth`, `fillOpacity` — **своя, независимая пульсация**, не через общий шаг `pulse` цепочки (shape-слои исключены из этого шага) |
| `pulseAmount` | number | 0–2 |

Убраны как мёртвые (не читались `drawShape`): `distributionMode`, `jitter`, `autoFitToCanvas`,
`seed`.

Старая shape-модель (`shapeGeometry`/`shapeStyle`/`shapeRepeat`/`shapeAudio`) по-прежнему
используется отдельно в image clip-маске (§3.4, `imageClipGeometry`/`imageClipStyle`/
`imageClipRepeat`/`imageClipAudio`) — та миграция её не затронула.

### 3.8 3D layer (`modules[0].type === '3d'`) — диагностический прототип, см. §21

| Поле | Тип |
|---|---|
| `threeDEffect` | ThreeDEffectName (из `frontend/src/visualizer/threeDEffects/registry.ts`, 5 записей) |
| `threeDParams` | Record<string, unknown> |

### 3.9 Transform (на каждый слой и глобально)
| Поле | Диапазон |
|---|---|
| `rotation` | 0–360° |
| `mirrorX` | boolean |
| `mirrorY` | boolean |
| `offsetX` | −100 … +100 (% half-width) |
| `offsetY` | −100 … +100 (% half-height) |
| `scale` | 0.25–4 |
| `scaleX` | 0.25–4 |
| `scaleY` | 0.25–4 |

---

## 4. Визуальные слои: эффекты и спектры

Спектры (генератор `'spectrum'`) вынесены отдельно от эффектов (генератор `'effect'`). Общие настройки частотной обработки живут в `spectrumCommon` / `effectSpectrumCommon`, а параметры конкретной реализации — в `spectrumParams` / `effectParams`.

### 4.1 Spectrum styles (`frontend/src/visualizer/shared/spectrum/registry.ts`)

**10 зарегистрированных стилей** (плюс 3 полностью закомментированных заготовки — `studioLine`, `studioOrbit`, `studioDots` — которые ещё не существуют в продукте):

| ID | Название | Тип | Заметки |
|---|---|---|---|
| `bars` | Spectrum Bars | базовый | octaveBands, bass/mid/treble |
| `circular` | Circular Spectrum | базовый | octaveBands (radial, mirrored) |
| `studio` | Spectrum (Studio) | базовый, stateful | `DEFAULT_SPECTRUM_STYLE`; layout/renderMode/sampleCount/mirror/glow/peak hold/color mapping |
| `customizable` | Customizable Spectrum | базовый, stateful | новый настраиваемый базовый стиль |
| `bars3d` | 3D Bars | базовый | новый |
| `isocity` | Iso City | базовый | новый |
| `crossingDetector` | Crossing Detector | базовый | новый; **скрыт из пикера**, используется для визуализации порогов crossing-детекторов (см. §19) |
| `BarsSpectrum` | Bars Spectrum | preset на `customizable` | зафиксированные параметры через `paramsDefaults`/`hiddenParams` |
| `radialLineSpectrum` | Radial Line Spectrum | preset на `studio` | зафиксированные параметры |
| `radialAreaSpectrum` | Radial Area Spectrum | preset на `studio` | зафиксированные параметры |
| `radialPointSpectrum` | Radial Point Spectrum | preset на `studio` | зафиксированные параметры |

Порядок в пикере: `studio`, `customizable`, затем остальные в порядке реестра (кроме `crossingDetector`).

### 4.2 Effects (`frontend/src/visualizer/shared/effects/registry.ts`)

**42 зарегистрированных эффекта** (39 доступны обычным пользователям, 3 `adminOnly`), сгруппированы по `EffectCategory`: `spectrum`, `geometry`, `particles`, `light`, `beat`, `perspective`, `overlay`.

| ID | Название | Категория | Stateful | usesSpectrum |
|---|---|---|---|---|
| `waveform` | Waveform | geometry | – | – |
| `neongrid` | Neon Grid | geometry | – | – |
| `hypnovortex` | Hypno Vortex | geometry | ✓ | – |
| `colorsmoke` | Color Glints | particles | ✓ | – |
| `fire` | Fire | particles | ✓ | – |
| `tunnelribbons` | Spline Flow | geometry | ✓ | – |
| `aurorabloom` | Aurora Bloom | light | ✓ | – |
| `neonorbital` | Neon Orbital | geometry | ✓ | – |
| `heartpulse` | Heart Pulse | beat | – | ✓ |
| `pulsehalo` | Pulse Halo | light | ✓ | ✓ |
| `beatgradientmirror` | Gradient Mirror (CrossingGradientMirror) | beat | – | – |
| `paletteblink` | Palette Blink | beat | – | – |
| `randomshapes` | Random Shapes | geometry | ✓ | – |
| `snow` | Snow | particles | ✓ | – |
| `laserfan` | Laser Fan | light | ✓ | ✓ |
| `laserbeams` | Laser Beams | geometry | ✓ | – |
| `prismcurtain` | Prism Curtain | light | ✓ | ✓ |
| `mandala` | Mandala | geometry | ✓ | ✓ |
| `lightning` | Lightning | particles | ✓ | – |
| `clouds` | Clouds | particles | ✓ | – |
| `rain` | Rain | particles | ✓ | – |
| `shockwave` | Shockwave | beat | ✓ | – |
| `glitch` | Glitch (VHS) | overlay | ✓ | – |
| `starfield` | Starfield (Warp) | particles | ✓ | – |
| `flyingribbons` | Infinite Ribbons | geometry | ✓ | – |
| `fireworks` | Fireworks | particles | ✓ | – |
| `kaleidoscope` | Kaleidoscope | geometry | ✓ | – |
| `wireframe3d` | Wireframe 3D | geometry | ✓ | – |
| `circuittraces` | Grid Pulse | geometry | ✓ | – |
| `vinylturntable` | Vinyl Turntable | geometry | ✓ | – |
| `bubbles` | Bubbles | particles | ✓ | – |
| `fireflies` | Fireflies | particles | ✓ | – |
| `liquidblob` | Liquid Blob | particles | ✓ | – |
| `dropzone` | Drop Zone | beat | ✓ | – |
| `tonalcomet` | Tonal Comet | light | ✓ | – |
| `gridtunnel` | Grid Tunnel | perspective | ✓ | – |
| `tunnelcity` | Block Conveyor | perspective | ✓ | ✓ |
| `filmgrain` | Film Grain | overlay | ✓ | – |
| `dustscratches` | Dust & Scratches | overlay | ✓ | – |
| `renderdiagnostics` | Render Diagnostics | – | – | – | `adminOnly` |
| `testeffect` | Test Effect | – | – | – | `adminOnly` |
| `audiofields` | Audio Fields Demo | – | – | – | `adminOnly` |

---

## 5. Палитры

**6 встроенных (без изменений):**
- `neon`, `ocean`, `fire`, `forest`, `synthwave`, `mono`

**Кастомная палитра:** произвольный массив hex-цветов (создаётся в UI).

**Сервер** может предоставлять дополнительные палитры через `GET /api/config`.

---

## 6. Аудио данные (AudioData)

`frontend/src/visualizer/shared/audioData.ts`

> ⚠️ **Важное изменение:** глобальный beat-детектор (`isBeat`, `bpm`, `beatStrength`, `timeSinceLastBeat`, `beatPhase`, `beatConfidence`, `tempoStability`) полностью удалён из `AudioData`. Его функционально заменяет новая система **crossing-детекторов** (§19). `docs/GuidePage.tsx` местами всё ещё ссылается на старые поля — это устаревшие фрагменты in-app справки, не факт кода.

### Частотный анализ
| Поле | Описание |
|---|---|
| `frequencies` | FFT-спектр по bin-ам, 0–1; сырой спектральный массив для технических и кастомных эффектов |
| `octaveBands` | 30 полос 1/3 октавы, 20 Hz – 20 kHz; музыкально сгруппированный спектр по мотивам audioMotion |
| `rawOctaveBands` | те же 30 полос, но raw (sensitivity=1, без сглаживания) — для визуализации порогов crossing-детекторов |
| `waveform` | 256 samples |
| `bass`, `mid`, `treble` | частотные полосы 0–1 |
| `subBass` | 20–60 Hz (kick drum) |
| `presence` | 2–5 kHz (вокал/гитара) |
| `air` | 10+ kHz (тарелки) |

### Спектральные дескрипторы
| Поле | Описание |
|---|---|
| `spectralCentroid` | центр тяжести спектра 0–1 |
| `spectralFlux` | скорость изменения спектра 0–1 |
| `spectralRolloff` | порог 85% энергии спектра 0–1 |
| `spectralRolloffHz` | то же в Hz |
| `spectralFlatness` | плоскость спектра 0–1 |
| `spectralSpread` | ширина распределения 0–1 |
| `spectralSkewness` | асимметрия спектра |
| `spectralKurtosis` | эксцесс (остроконечность) спектра |

### Динамика
| Поле | Описание |
|---|---|
| `energy` | RMS 0–1 |
| `energySmoothed` | медленный RMS ~200ms |
| `energySlope` | дельта сглаженной энергии |
| `crestFactor` | peak / RMS |
| `loudnessDb` | RMS в dBFS |
| `dynamicRangeDb` | crest factor в dB |

### Высота тона
| Поле | Описание |
|---|---|
| `pitchHz` | основная частота в Hz (0 = неизвестно) |
| `pitchClass` | 0–11 (C..B), −1 = неизвестно |
| `pitchConfidence` | 0–1 (пик автокорреляции) |
| `tonalRatio` | тональность 0–1 |
| `noiseRatio` | шумовая составляющая 0–1 |

### Инструментальные полосы
| Поле | Описание |
|---|---|
| `kick` | 40–120 Hz |
| `snare` | ~180–2500 Hz |
| `hat` | ~6–12 kHz |
| `onsetStrength` | сила атаки 0–1 |
| `transientRate` | 0–1 плотность недавних транзиентов |

### Crossing-детекторы (новое, см. §19)
| Поле | Описание |
|---|---|
| `crossings` | `Array<{active, level}>`, по одному элементу на детектор проекта (`crossingDetectors[]`) |

### Прочее
| Поле | Описание |
|---|---|
| `novelty` | 0–1 (признак смены секции) |
| `deltaTime` | секунд на кадр (1/fps) |

---

## 7. Воспроизведение аудио

| Функция | Описание |
|---|---|
| Загрузка файла | mp3, wav, flac, ogg и др.; теперь сохраняется как account-level ассет (§17.1) |
| Микрофон | getUserMedia, echo cancellation |
| Display audio | Screen Capture API (только Chrome/Edge) |
| Play / Pause | Web Audio API |
| Seek | произвольная позиция |
| Volume | 0–1.5 |
| Loop | toggle |

---

## 8. Запись и экспорт

### 8.1 Live Recording
- Записывает canvas + аудио через MediaRecorder
- Старт/стоп: кнопка в UI или клавиша `R`
- Скачивается как видеофайл

### 8.2 Local Export (WebCodecs)
- Только Chrome 94+ / Edge
- FPS: 30, 60, 120
- Разрешения: screen, 720p, 1080p, 1440p, 4K
- Quality: auto, high, ultra
- Необязательный export range: поля `От` / `До`
- Формат ввода диапазона: `m:ss`, `h:mm:ss` или просто секунды
- Пустое `От` = с начала трека; пустое `До` = до конца трека
- Range применяется только к export, не влияет на live preview и manual recording
- Для stateful-эффектов local export делает context-preserving preroll до `От`, чтобы хвосты/trail/дым/огонь стартовали без "холодного" кадра
- Прогресс: frames encoded
- Всё на устройстве, без сервера (выделенного backend render-эндпоинта больше нет)

### 8.4 Битрейты по умолчанию
| Разрешение | high | ultra |
|---|---|---|
| 720p | 8 Mbps | 16 Mbps |
| 1080p | 16 Mbps | 32 Mbps |
| 1440p | 24 Mbps | 48 Mbps |
| 4K | 40 Mbps | 80 Mbps |

---

### 8.5 Email verification gate
- Regular users (`role = user`) must verify email before they can use projects, renders, and editor routes.
- While `emailVerified = false`, only profile and account-related actions remain available.
- Protected backend features return `403` with `errorCode: EMAIL_NOT_VERIFIED`.
- Admin users (`role = admin`) are not blocked by unverified email status.
- Production email provider: **Resend** (configured and used for verification/reset/change-email flows).

---
## 9. Backend API

Зарегистрированные плагины (`backend/src/index.ts`): `/api/auth`, `/api/admin`, `/api/projects`, `/api/audio-assets`, `/api/layer-templates`, `/api/fonts`, `/api/crossing-presets`, `/api/demo-projects`, `/api/storage`, `/api/feedback`, плюс верхнеуровневые `GET /api/config`, `GET /api/health`, `GET /api/readiness`.

> Отдельного backend-эндпоинта для рендер-джобов (`POST /api/render-jobs` и т.п.) больше не существует — оффлайн-рендер полностью клиентский (WebCodecs, §8.2).

### Auth (`/api/auth/*`)
| Endpoint | Метод | Описание |
|---|---|---|
| `/register` | POST | email + password → user + tokens |
| `/login` | POST | email + password → user + tokens |
| `/logout` | POST | очищает refreshToken cookie |
| `/refresh` | POST | refreshToken → новый accessToken |
| `/me` | GET | текущий пользователь (требует auth) |
| `/me` | PATCH | обновить свои настройки (admin: `adminOperationalEmails`) |
| `/export-data` | GET | структурированный экспорт данных пользователя (JSON) |
| `/send-verification` | POST | отправить письмо верификации |
| `/change-email/request` | POST | запросить смену email (шлёт письмо на новый адрес) |
| `/verify-email` | POST | верифицировать email по токену |
| `/forgot-password` | POST | запросить сброс пароля |
| `/reset-password` | POST | сбросить пароль по токену |
| `/change-password` | POST | сменить пароль (требует auth) |
| `/account` | DELETE | удалить аккаунт (требует auth) |

### Projects (`/api/projects/*`, все требуют auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список проектов, cursor-пагинация (`?cursor&limit&hideLayerTemplateSources&layerCompositionsOnly`) |
| `/` | POST | создать проект |
| `/:id` | GET | получить проект |
| `/:id/copy` | POST | дублировать проект вместе с медиа |
| `/:id` | PUT | обновить проект |
| `/:id` | DELETE | удалить проект + аудиофайл |
| `/:id/audio` | POST | загрузить аудио (multipart, max 500 MB); создаёт запись в `userAudioAssets`, возвращает `audioAssetId`/`audioUrl` |
| `/:id/images` | POST | загрузить изображение → `{ imageUrl, imageName }` (с проверкой user storage quota) |
| `/:id/images/:imageId` | GET | скачать загруженное изображение |
| `/:id/thumbnail` | POST | загрузить миниатюру (с проверкой user storage quota) |
| `/:id/thumbnail` | GET | скачать миниатюру |

### Audio Assets (`/api/audio-assets/*`, требуют auth) — новое
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список account-level аудио пользователя (`?omitProjectId`) |
| `/:id/stream` | GET | стриминг аудиофайла |

### Layer Templates (`/api/layer-templates/*`) — новое
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список admin-curated шаблонов композиций слоёв |
| `/:id` | GET | получить шаблон |
| `/from-project/:projectId` | POST | создать шаблон из проекта (admin-only) |
| `/:id` | DELETE | удалить шаблон (admin-only) |
| `/:id/thumbnail` | GET | миниатюра шаблона |

### Fonts (`/api/fonts/*`) — новое
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список доступных шрифтов (admin-curated + свои приватные) |
| `/:id/file` | GET | файл шрифта |
| `/mine` | POST | загрузить приватный шрифт (требует auth + verified email) |
| `/mine/:id` | DELETE | удалить свой приватный шрифт |
| `/admin?licenseType=` | POST | добавить шрифт в глобальную библиотеку (admin-only) |
| `/admin/:id` | DELETE | удалить шрифт из глобальной библиотеки (admin-only) |

### Crossing Presets (`/api/crossing-presets/*`) — новое
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список сохранённых конфигураций crossing-детекторов |
| `/` | POST | создать пресет (admin-only) |
| `/:id` | PATCH | переименовать/обновить пресет (admin-only) |
| `/:id` | DELETE | удалить пресет (admin-only) |

### Demo Projects (`/api/demo-projects/*`, public read-only)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | публичный список demo-проектов, которые опубликовал admin |
| `/:id` | GET | получить demo-проект |
| `/:id/audio` | GET | аудио demo-проекта |
| `/:id/images/:imageId` | GET | изображение demo-проекта |
| `/:id/thumbnail` | GET | миниатюра demo-проекта |

### Admin (`/api/admin/*`, требует `auth + verified email + role=admin`)
| Endpoint | Метод | Описание |
|---|---|---|
| `/users` | GET | список пользователей |
| `/users/:userId/ban` | PATCH | бан/разбан |
| `/users/:userId` | DELETE | удалить пользователя |
| `/storage-policy` | GET/PUT | получить/изменить storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) |
| `/storage-policy/rollback` | POST | откат storage policy по `historyId` |
| `/users/:userId/storage/recalculate` | POST | форс-пересчёт storage usage пользователя |
| `/backup/request` | POST | отправить одноразовый код подтверждения backup на email админа |
| `/backup/create` | POST | создать снапшот backup (подтверждается кодом) |
| `/backup/:backupId/download` | GET | скачать backup (tar.gz, стриминг) |
| `/uploads/orphans` | GET | найти "осиротевшие" файлы в uploads (`?limit`) |
| `/uploads/orphans/cleanup` | POST | удалить осиротевшие файлы |

### Storage (`/api/storage/*`, требует auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/me` | GET | `{ usage }` — текущее использование хранилища пользователем |

### Feedback (`/api/feedback/*`) — новое
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | POST | форма обратной связи (rate-limited, опциональное вложение); уходит на `FEEDBACK_EMAIL` или верифицированным admin |

### Прочее
| Endpoint | Описание |
|---|---|
| `GET /api/config` | `{ palettes }` |
| `GET /api/health` | `{ ok: true }` |
| `GET /api/readiness` | проверка БД + записываемости uploads-директории (новое, отдельно от `/api/health`) |

### Security headers (backend)
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (ограничения capability; разрешены только необходимые для приложения на `self`)
- `Content-Security-Policy` включён в production (в dev отключён для удобства разработки)

---

## 10. Горячие клавиши

Сгруппированы в HotkeysModal на разделы Playback / Edit / Project (`frontend/src/hotkeys.ts`):

| Клавиша | Действие |
|---|---|
| `Space` | Play / Pause |
| `F` | Fullscreen |
| `R` | Start / Stop recording |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+D` | Дублировать активный слой |
| `Delete` | Удалить активный слой |
| `Стрелки` (`Shift` — крупный шаг) | Сдвинуть активный слой (`transform.offsetX`/`offsetY`); автоматически включает шаг `transform` на слое, если он ещё не включён |
| `Ctrl+S` | Сохранить проект |

---

## 11. Шрифты

`frontend/src/visualizer/fonts.ts` — фиксированный список **системных шрифтов удалён** (Arial/Impact/Georgia/Times New Roman/Courier New/Verdana/Trebuchet MS в коде больше нет).

### Google Fonts (14, было 12)
Roboto, Open Sans, Lato, Poppins, Raleway, Playfair Display, Quicksand, Abril Fatface, Pacifico, Orbitron, Press Start 2P, Dancing Script, **Noto Sans Symbols**, **Noto Sans Symbols 2**

Загрузка динамическая при создании текстового слоя. Кэш готовности шрифта через `document.fonts.check()`.

### Кастомные шрифты (новое)
- **Admin-curated библиотека**: admin загружает шрифты, доступные всем пользователям, с указанием `licenseType` и авто-детектом лицензии из самого файла шрифта (`backend/src/fonts/licenseDetect.ts`) для сверки (таблица `adminFonts`)
- **Приватные шрифты пользователя**: загружаются в свой аккаунт, не видны другим пользователям и admin-панели (таблица `userFonts`)
- Резолвятся на клиенте через `resolveCustomFontUrl()` по префиксу семейства (`af_` — admin font, `uf_` — user font)
- Учитываются в storage quota пользователя (категория Fonts, §2.12)

---

## 12. Темы (4)

Без изменений (`frontend/src/theme.ts`):

| ID | Описание |
|---|---|
| `standard` | Тёмная тема по умолчанию |
| `light` | Светлая |
| `blue` | Синие акценты |
| `ultra-black` | Высококонтрастная тёмная |

Хранится в `localStorage` (`ml_theme`), применяется через `data-theme` атрибут на `<html>`.

---

## 13. Локализация

- Языки: **EN**, **RU** — теперь **~686 ключей в EN / ~693 в RU** (`frontend/src/i18n/index.tsx`; было 543, оба блока выросли примерно на четверть; небольшой разрыв в ~7 ключей между языками стоит перепроверять при следующем большом обновлении i18n)
- Автодетект: `navigator.language.startsWith('ru')`
- Хранится в `localStorage` (`ml_lang`)
- Переключение в TopBar

---

## 14. Undo / Redo

- Max 50 снимков состояния
- Snapshot содержит: `layers`, `backgroundColor`, `sensitivity`, `smoothing`, `aspectRatio`, `transform`
- Дебаунс 400ms на визуальные изменения
- `Ctrl+Z` / `Ctrl+Y` (или `Ctrl+Shift+Z`)

---

## 15. Прочие функции

| Функция | Описание |
|---|---|
| Drag & drop аудио | на Canvas или в Sidebar |
| Fullscreen | через Browser API |
| Auto-save | при изменениях (debounced 400ms), только при открытом проекте и auth |
| Demo режим | публичные демо-проекты на `/demo-projects`; не-admin сохраняет только в копию, admin может сохранять в исходник |
| Loop playback | повтор трека |
| Toast уведомления | автоскрытие ~3 сек |
| Layer drag-and-drop | сортировка в Sidebar |
| Aspect ratios | 5 пресетов: 16:9, 4:3, 1:1, 21:9, 9:16 |
| Preview resolutions | 360p, 480p, 720p, 1080p, 4K |
| Image auto-compress | при загрузке > 5 MB (WebP/PNG, несколько итераций) |
| Crop через overlay | drag handles в LayerOverlay |
| Per-layer audio | отдельные sensitivity/smoothing на слой |
| Layer timeline (segments) | несколько независимых интервалов видимости слоя, см. §18 |
| Image clip-mask | вырезание изображения по форме (rect/ellipse/line/polygon/heart/star), см. §3.4 |
| Motion presets | spin/swing/sway/pan&zoom, см. §3.1 |

---

## 16. База данных (SQLite, drizzle-orm)

`backend/src/db/schema.ts` — **10 таблиц** (было 3 логических группы):

| Таблица | Поля / назначение |
|---|---|
| `users` | id, email, passwordHash, role, banPermanent, bannedUntil, emailVerified, verification/reset/pending-email поля, `adminBackupCode*` (2FA-код для backup), `adminOperationalEmails`, createdAt |
| `userAudioAssets` | **новое** — account-level аудиофайлы, переиспользуемые между проектами (id, userId, filePath, fileName, byteSize, createdAt) |
| `projects` | id, userId, isDemoProject, `isLayerComposition`, name, settings (JSON), audioPath, audioFileName, `audioAssetId` (FK на `userAudioAssets`), thumbnailPath, createdAt, updatedAt |
| `layerTemplates` | **новое** — admin-curated шаблоны композиций слоёв (id, name, sourceProjectId, createdByUserId, layers JSON, thumbnailPath) |
| `crossingPresets` | **новое** — сохранённые конфигурации crossing-детекторов (id, name, config JSON, createdByUserId) |
| `storagePolicy` + `storagePolicyHistory` | активная storage policy + история версий (rollback) |
| `userStorageStats` | **новое** — закэшированное использование хранилища на пользователя (projectMediaBytes, fontBytes, totalBytes, updatedAt, recalculatedAt) |
| `adminFonts` | **новое** — глобальная библиотека шрифтов с трекингом лицензий |
| `userFonts` | **новое** — приватные шрифты пользователя |

---

## 17. Roles, Bans, Admin Panel

Кратко:
- Роли `user` и `admin`.
- Временные и вечные баны пользователя.
- Для admin — маршрут **`/admin`** со списком пользователей, баном (время/навсегда), разбаном и удалением пользователя.
- Для admin — секция управления storage policy: `maxStorageBytesPerUser` + `warnAtPercent`, история версий и rollback.
- Для admin — управление backup (запрос кода, создание снапшота, скачивание tar.gz) и поиск/очистка "осиротевших" файлов в uploads (§9 Admin).
- В поле storage policy (bytes) в UI показывается подсказка перевода введённого значения в `GB` и `MB`.
- Для admin нет bypass-режима рендера: действуют те же ограничения policy, что и для остальных пользователей.

Подробно: см. `docs/ADMIN_ROLES_AND_BANS.md`.

---

## 18. Timeline mode (новое)

Project-level переключатель (`timelineMode`, сохраняется в project settings), применяется одновременно к live-превью (`VisualizerEngine.setTimelineMode`) и к offline preview worker.

- `frontend/src/components/LayerTimeline.tsx` — отдельная панель тайм-лайна: zoom 1×–50×, snapping, drag-resize интервалов, "follow playhead", сворачивание панели
- Состояние UI-панели (высота/свёрнутость/follow) персистится в `localStorage` (`timeline-collapsed`, `timeline-height`, `timeline-follow`)
- На уровне слоя видимость теперь может задаваться несколькими независимыми интервалами через `segments: LayerTimeSegment[]`, а не только одним `startTime`/`endTime` (legacy-режим сохранён для обратной совместимости — игнорируется, если `segments` непустой)
- См. `docs/timeline-mode-requirements.md`, `docs/timeline-feature-analysis.md`

---

## 19. Crossing-детекторы (новое)

Заменяет собой удалённый глобальный beat-детектор (§6) новой, настраиваемой пользователем аудио-реактивной примитивой.

- Project-level массив `crossingDetectors: CrossingConfig[]` (`frontend/src/visualizer/shared/audioDefaults.ts`), по умолчанию один детектор
- `CrossingConfig`: `label`, `freqMin`/`freqMax` (0–1 позиция в 30 октавных полосах), `threshold` (0–1, по raw-шкале `rawOctaveBands`), `hysteresis` (дед-бэнд перед сбросом), `holdFrames` (кадры удержания активного состояния)
- Результат на кадр — `AudioData.crossings: Array<{active, level}>`, по одному элементу на детектор
- Слой может подписаться на детектор(ы) через `crossingSources: number[]` (эффекты) — например `beatgradientmirror` (`CrossingGradientMirrorEffect`)
- Отдельный spectrum-стиль `crossingDetector` визуализирует пороги/уровни детектора (скрыт из обычного пикера спектров)
- Сохранённые конфигурации доступны как admin-curated пресеты через `/api/crossing-presets/*` (таблица `crossingPresets`)

---

## 20. Layer templates / композиции (новое)

- Admin может пометить проект как `isLayerComposition` и превратить его в переиспользуемый **layer template** (`POST /api/layer-templates/from-project/:projectId`)
- Шаблоны хранятся в таблице `layerTemplates` (name, sourceProjectId, layers JSON, thumbnailPath) и доступны всем пользователям как стартовые наборы слоёв при добавлении слоя в Sidebar (§2.2)
- Управление (создание/удаление) — admin-only; чтение — публичное (`optionalAuth`)

---

## 21. 3D effect layers (генератор `'3d'`) — диагностический прототип

WebGL/three.js слой, отдельный от 2D-эффектов; используется, чтобы прощупать, стоит ли развивать 3D-рендеринг дальше (см. `CLAUDE.md` → "Adding a new 3D effect").

**5 зарегистрированных сцен** (`frontend/src/visualizer/threeDEffects/registry.ts`):

| ID | Название |
|---|---|
| `orbitgrid` (по умолчанию) | Orbit Grid (3D) |
| `tunnel` | Frequency Tunnel (3D) |
| `lasermaze` | Laser Maze Grid (3D) |
| `cymaticplate` | Cymatic Plate (3D) |
| `laserrays` | Laser Rays (3D) |

Живёт в `frontend/`, а не в `shared/` — зависит от `three`, у бэкенда нет причин это грузить даже гипотетически (в отличие от 2D-эффектов). Не валидируется и не перечисляется через `/api/config`.

---

*Документ обновлён 2026-07-12 на основе анализа кода. При изменении функционала — обновлять здесь.*
