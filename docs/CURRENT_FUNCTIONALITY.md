# Visiomuson — Полный список функционала (для тестирования)

> Документ описывает **текущее состояние** приложения на дату 2026-05-03.
> Используется как основа для регрессионного тестирования перед внесением новых изменений.

---

## 1. Общее описание

Visiomuson — веб-приложение для создания аудиореактивной визуализации и экспорта видео.

**Стек:**
- Frontend: React + TypeScript (Vite)
- Backend: Fastify + SQLite
- Shared: эффекты и утилиты, используются на клиенте и сервере

**Контексты рендеринга (визуал должен совпадать между режимами):**
| Контекст | Файл |
|---|---|
| Live preview (RAF, main thread) | `frontend/src/visualizer/VisualizerEngine.ts` |
| Local recording (Web Worker) | `frontend/src/visualizer/VisualizerWorker.ts` |
| Local WebCodecs export | `frontend/src/offline/OfflineRenderWorker.ts` |
| Server export (napi-rs/canvas) | `backend/src/render/renderer.ts` |

---

## 2. UI — Компоненты и контролы

### 2.1 TopBar
- Название проекта (редактируемое)
- Кнопки: New, Save, Load
- Список проектов (dropdown с удалением)
- Индикатор активного рендера в шапке (server/local)
- Popover по клику на индикатор: прогресс, очередь, cancel server job, предупреждение для local render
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

**Воспроизведение:**
- Play / Pause
- Timeline seek bar
- Текущее время / общая длительность

**Мастер-аудио:**
- Sensitivity: 0–3 (по умолчанию 1)
- Smoothing: 0–1 (по умолчанию 0.8)
- Master Volume: 0–1.5

**Визуальные настройки:**
- Background color picker
- Aspect ratio: `16:9`, `4:3`, `1:1`, `21:9`, `9:16`
- Глобальный transform canvas

**Слои:**
- Панель слоёв с drag-and-drop сортировкой
- Добавление слоёв: Effect / Image / Text / Shape / Spectrum; шаблоны композиций слоёв (если настроены)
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
- Таблица горячих клавиш (EN + RU)
- Закрытие: кнопка или `Escape`

### 2.6 AuthModal
- Вкладки Login / Register
- Валидация email и пароля (min 8 символов)

### 2.7 ExportPanel
- Переключатель режима: "On This Device" / "Via Server"
- Настройки разрешения, FPS, качества
- Чекбокс "Remove watermark"
- Блокировка кнопки экспорта, если уже есть незавершённый render job (server/local)
- Подсказка о блокировке запуска нового экспорта
- Для server export отображается preflight-warning до клика по кнопке
- Опции FPS в server export фиксированные (`30/60/120`), а фактическая проверка идёт на backend по render policy
- Preflight в UI носит предупредительный характер и не блокирует кнопку старта сам по себе

### 2.8 EffectPickerModal
- Карточки эффектов из `getEffectNamesForRole(role)`: **16** имён в `GET /api/config` → `effects`; в UI для обычного пользователя **13** карточек (без `adminOnly`), для admin — все 16; анимированное превью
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
- `Рендеры` (`renders`)
- `Профиль` (`profile`)

Админ-панель: отдельный маршрут **`/admin`** (только `role = admin`), не вкладка внутри `/app`.

### 2.11 Renders page (`/app?tab=renders`)
- Список активных (`queued`/`processing`) и готовых (`done + hasOutput`) рендеров пользователя
- Компактные карточки: миниатюра слева, метаданные и действия справа
- Плейсхолдер с иконкой для рендеров без миниатюры
- Для активных: статус + progress bar
- Для готовых: Download + Delete file (через confirm modal)
- Показ оставшегося срока хранения файла
- Инфо-блок над списком: срок хранения, автообновление, предупреждение про удаление
- Автообновление списка (polling)

### 2.12 Profile page (`/app?tab=profile`) — Storage block
- Отображение usage в процентах + progress bar
- Отображение суммарного объёма: `used / max`
- Детализация по категориям:
  - Project media (audio, images, project thumbnails)
  - Rendered files (output MP4 + render thumbnails)
  - Reserved for queued renders (зарезервированный объём)
- Предупреждение near-limit и отдельное сообщение при exceeded

---

## 3. Слои — типы и поля

### 3.1 Общие поля (все слои)
| Поле | Тип | Диапазон |
|---|---|---|
| `id` | string | — |
| `layerType` | enum | `effect`, `image`, `text`, `shape` |
| `visible` | boolean | — |
| `opacity` | number | 0–1 |
| `blendMode` | enum | `source-over`, `screen`, `lighter`, `multiply` |
| `transform` | EffectTransform | см. 3.6 |
| `cropLeft` | number | 0–1 |
| `cropRight` | number | 0–1 |
| `cropTop` | number | 0–1 |
| `cropBottom` | number | 0–1 |
| `layerSensitivity` | number? | 0.2–3 (если не задан — используется глобальный) |
| `layerSmoothing` | number? | 0–0.99 (если не задан — используется глобальный) |
| `startTime` | number? | секунды от начала аудио (null = без ограничения) |
| `endTime` | number? | секунды (null = без ограничения) |

### 3.2 Effect layer (`layerType: 'effect'`)
| Поле | Тип |
|---|---|
| `effect` | EffectName (берётся из `shared/effects/registry.ts`) |
| `palette` | string |
| `customPalette` | string[] (hex) |
| `effectParams` | Record<string, unknown> (параметры конкретного эффекта) |

### 3.3 Image layer (`layerType: 'image'`)
| Поле | Тип | Описание |
|---|---|---|
| `imageDataUrl` | string | data URL (base64) или `/api/projects/:id/images/:file` |
| `imageName` | string | имя файла |
| `fit` | enum | `contain`, `cover`, `fill`, `none` |
| `pulse` | boolean | пульсация с энергией |
| `pulseIntensity` | number | 0–1 |

Ограничения изображений:
- Макс. размер: 5 MB
- Автоматическое сжатие (WebP → PNG), несколько итераций
- Макс. разрешение после сжатия: 4096 → 1024px

### 3.4 Text layer (`layerType: 'text'`)
| Поле | Тип | Описание |
|---|---|---|
| `text` | string | содержимое |
| `fontFamily` | string | шрифт |
| `fontSize` | number | в "1080p units" |
| `fontWeight` | enum | `normal`, `bold` |
| `fontStyle` | enum | `normal`, `italic` |
| `textColor` | string | hex |
| `textDecoration` | enum | `none`, `underline`, `line-through` |
| `textStrokeEnabled` | boolean | — |
| `textStrokeColor` | string | hex |
| `textStrokeOpacity` | number | 0–1 |
| `textStrokeWidth` | number | px в 1080p units |
| `textAlign` | enum | `left`, `center`, `right` |
| `pulse` | boolean | пульсация с энергией |
| `pulseIntensity` | number | 0–1 |

### 3.5 Shape layer (`layerType: 'shape'`)
| Поле | Тип | Описание |
|---|---|---|
| `shapeKind` | enum | `rect`, `ellipse`, `line`, `polygon` |
| `shapeStyle.renderMode` | enum | `fill`, `stroke`, `fill+stroke` |
| `shapeStyle.fillColor` | string | hex |
| `shapeStyle.fillOpacity` | number | 0–1 |
| `shapeStyle.strokeColor` | string | hex |
| `shapeStyle.strokeOpacity` | number | 0–1 |
| `shapeStyle.strokeWidth` | number | px в 1080p units |
| `shapeGeometry.width` | number | в % от канваса |
| `shapeGeometry.height` | number | в % от канваса |
| `shapeGeometry.cornerRadius` | number | в % от минимальной стороны |
| `shapeGeometry.sides` | number | 3–12 (для polygon) |
| `shapeGeometry.lineCap` | enum | `butt`, `round`, `square` |
| `shapeRepeat.distributionMode` | enum | `single`, `repeat` |
| `shapeRepeat.repeatCount` | number | 1–200 |
| `shapeRepeat.layout` | enum | `grid`, `radial` |
| `shapeRepeat.gapX` / `shapeRepeat.gapY` | number | шаг сетки, % |
| `shapeRepeat.radialRadius` | number | радиус, % |
| `shapeRepeat.radialStartAngle` | number | угол в градусах |
| `shapeRepeat.jitter` | number | 0–1 |
| `shapeRepeat.autoFitToCanvas` | boolean | авто-вписывание повторов |
| `shapeRepeat.seed` | number | seed для детерминированного jitter |
| `shapeAudio.pulseMode` | enum | `none`, `scale`, `strokeWidth`, `fillOpacity` |
| `shapeAudio.pulseAmount` | number | 0–2 |

### 3.6 Transform (на каждый слой и глобально)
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

Спектры (`layerType: 'spectrum'`) вынесены отдельно от эффектов (`layerType: 'effect'`). Общие настройки частотной обработки живут в `spectrumCommon` / `effectSpectrumCommon`, а параметры конкретной реализации — в `spectrumParams` / `effectParams`.

### 4.1 Spectrum styles

| ID | Название | Реагирует на | Stateful | Параметры |
|---|---|---|---|---|
| `bars` | Spectrum Bars | octaveBands, bass/mid/treble | нет | `spectrumCommon`; `spectrumParams`: barDensity, mirrorBars, cornerRadius |
| `circular` | Circular Spectrum | octaveBands (radial, mirrored) | нет | `spectrumCommon`; `spectrumParams`: rotate |
| `studio` | Spectrum | octaveBands, spectralCentroid, energy, beat | частично stateful внутри renderer instance | `spectrumCommon`; `spectrumParams`: layout, renderMode, sampleCount, mirror, glow, peak hold, smoothing, color mapping |
| `radialLineSpectrum` | Radial Line Spectrum | octaveBands | частично stateful через `studio` | preset на базе `studio`: настройки зафиксированы через `paramsDefaults` / `hiddenParams` |
| `radialAreaSpectrum` | Radial Area Spectrum | octaveBands | частично stateful через `studio` | preset на базе `studio`: настройки зафиксированы через `paramsDefaults` / `hiddenParams` |
| `radialPointSpectrum` | Radial Point Spectrum | octaveBands | частично stateful через `studio` | preset на базе `studio`: настройки зафиксированы через `paramsDefaults` / `hiddenParams` |

### 4.2 Effects

| ID | Название | Реагирует на | Stateful | Параметры |
|---|---|---|---|---|
| `waveform` | Waveform | waveform array | нет | lineWidth |
| `neongrid` | Neon Grid | energy, beat | нет | — |
| `hypnovortex` | Hypno Vortex | spectralCentroid, beatStrength | да | rotationSpeed |
| `colorsmoke` | Color Glints | spectralFlux, energy | да | seed |
| `fire` | Fire | energy, bass | да | — |
| `tunnelribbons` | Tunnel Ribbons | energy, presence | да | — |
| `aurorabloom` | Aurora Bloom | energy, spectral | да | — |
| `neonorbital` | Neon Orbital | energy, beat | да | ringsCount |
| `heartpulse` | Heart Pulse | feltImpact, beat/front impulse, octaveBands | да | `effectSpectrumCommon`; `effectParams`: lineWidth, glowStrength, minSize, spectrumMass, beatStrength |
| `pulsehalo` | Pulse Halo | octaveBands (mirrored radial halo) | да | `effectSpectrumCommon`; `effectParams`: diskSize, glowStrength, colorSplit |
| `beatgradientmirror` | Beat Gradient Mirror | beatStrength, beatPhase | да | angle |
| `paletteblink` | Palette Blink | beat / hit events | да | style, angle, flashDurationMs, cycleColors |
| `randomshapes` | Random Shapes | energy, beat, onset / спектральные поля (параметризуется) | да | `effectParams` (см. схему в реестре) |
| `renderdiagnostics` | Render Diagnostics | все поля | нет | — (`adminOnly`) |
| `testeffect` | Test Effect | все поля | нет | — (`adminOnly`) |
| `audiofields` | Audio Fields Demo | все поля (отладочный) | нет | — (`adminOnly`) |

---

## 5. Палитры

**6 встроенных:**
- `neon`, `ocean`, `fire`, `forest`, `synthwave`, `mono`

**Кастомная палитра:** произвольный массив hex-цветов (создаётся в UI).

**Сервер** может предоставлять дополнительные палитры через `GET /api/config`.

---

## 6. Аудио данные (AudioData)

### Частотный анализ
| Поле | Описание |
|---|---|
| `frequencies` | FFT-спектр по bin-ам, 0–1; сырой спектральный массив для технических и кастомных эффектов |
| `octaveBands` | 30 полос 1/3 октавы, 20 Hz – 20 kHz; музыкально сгруппированный спектр по мотивам audioMotion |
| `waveform` | 256 samples |
| `bass`, `mid`, `treble` | частотные полосы 0–1 |
| `subBass` | 20–60 Hz (kick drum) |
| `presence` | 2–5 kHz (вокал/гитара) |
| `air` | 10+ kHz (тарелки) |

**Замечание по спектру:** `frequencies` и `octaveBands` существуют параллельно.
- `frequencies` лучше подходит для низкоуровневых FFT-эффектов, где нужна детализация по bin-ам.
- `octaveBands` лучше подходит для музыкальных визуализаций: столбцы, радиальные спектры, halo-формы.
- Новые спектральные эффекты по умолчанию должны опираться на `octaveBands`, а `frequencies` использовать только когда действительно нужна более “сырая” геометрия.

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

### Ритм и биты
| Поле | Описание |
|---|---|
| `isBeat` | boolean |
| `bpm` | оценочный BPM |
| `beatStrength` | 0–1 |
| `timeSinceLastBeat` | ms |
| `beatPhase` | 0–1 (фаза внутри удара) |
| `beatConfidence` | уверенность детектора 0–1 |
| `tempoStability` | стабильность темпа 0–1 |
| `transientRate` | частота транзиентов 0–1 |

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

### Прочее
| Поле | Описание |
|---|---|
| `novelty` | 0–1 (признак смены секции) |
| `deltaTime` | секунд на кадр (1/fps) |

---

## 7. Воспроизведение аудио

| Функция | Описание |
|---|---|
| Загрузка файла | mp3, wav, flac, ogg и др. |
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
- Всё на устройстве, без сервера

### 8.3 Server Export
- Работает в любом браузере
- Загружает аудио + настройки на сервер
- Необязательный export range: поля `От` / `До`
- Формат ввода диапазона: `m:ss`, `h:mm:ss` или просто секунды
- Пустое `От` = с начала трека; пустое `До` = до конца трека
- Backend нормализует диапазон под frame grid текущего FPS и сохраняет уже нормализованные `renderStartSec` / `renderEndSec` в job settings
- Preflight, storage estimate и duration summary считаются по длительности выбранного диапазона, а не по длине всего трека
- Audio в итоговом MP4 mux'ится только для выбранного диапазона
- `timelineMode` при export продолжает работать по абсолютному времени исходного трека, а не по локальному времени куска
- Перед постановкой в очередь проходит server render preflight:
  - frontend получает coarse capabilities через `GET /api/config`
  - backend сам считает финальный preflight по длительности выбранного диапазона (или всего трека, если range не задан) + настройкам рендера
  - preflight используется как advisory-сигнал (warning), а не как отдельная блокировка постановки job в очередь
- Жёсткие лимиты берутся из render policy (с учётом ENV caps) и валидируются в `POST /api/render`
- Web API ставит job в БД (`queued`)
- Отдельный render worker обрабатывает очередь из БД и рендерит MP4
- Прогресс: polling API (`queuePosition` если в очереди)
- Чекбокс "Remove watermark" (требует auth)
- Перед постановкой job оценивается размер будущего output (`estimatedOutputBytes`) и резервируется в user quota
- При нехватке доступного места backend возвращает `429` + `errorCode: STORAGE_QUOTA_EXCEEDED` (новый рендер не ставится в очередь)
- Зарезервированный объём снимается автоматически после завершения/ошибки/отмены job; фактически занятый объём пересчитывается по output/thumbnail
- При server export для аудио, загруженного из проекта, клиент сохраняет корректную пару `filename extension + MIME` (например, WAV не переименовывается в MP3), чтобы не ломать backend-валидацию multipart
- Скачивание с `/api/render/{jobId}/download`
- Отмена задания: `DELETE /api/render/{jobId}`
- История и файлы доступны на странице `/app?tab=renders`
- Для каждого готового рендера может быть thumbnail (small jpeg)
- TTL хранения output-файлов: до 24 часов после завершения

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
- Production email provider: **Resend** (configured and used for verification/reset flows).

---
## 9. Backend API

### Auth (`/api/auth/*`)
| Endpoint | Метод | Описание |
|---|---|---|
| `/register` | POST | email + password → user + tokens |
| `/login` | POST | email + password → user + tokens |
| `/logout` | POST | очищает refreshToken cookie |
| `/refresh` | POST | refreshToken → новый accessToken |
| `/me` | GET | текущий пользователь (требует auth) |
| `/send-verification` | POST | отправить письмо верификации |
| `/verify-email` | POST | верифицировать email по токену |
| `/forgot-password` | POST | запросить сброс пароля |
| `/reset-password` | POST | сбросить пароль по токену |
| `/change-password` | POST | сменить пароль (требует auth) |
| `/account` | DELETE | удалить аккаунт (требует auth) |

### Projects (`/api/projects/*`, все требуют auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список проектов |
| `/` | POST | создать проект |
| `/:id` | GET | получить проект |
| `/:id` | PUT | обновить проект |
| `/:id` | DELETE | удалить проект + аудиофайл |
| `/:id/audio` | POST | загрузить аудио (multipart, max 500 MB; с проверкой user storage quota) |
| `/:id/images` | POST | загрузить изображение → `{ imageUrl, imageName }` (с проверкой user storage quota) |
| `/:id/images/:file` | GET | скачать загруженное изображение |
| `/:id/thumbnail` | POST | загрузить миниатюру (с проверкой user storage quota) |
| `/:id/thumbnail` | GET | скачать миниатюру |

### Demo Projects (`/api/demo-projects/*`, public read-only)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | публичный список demo-проектов, которые опубликовал admin |
| `/:id` | GET | получить demo-проект |
| `/:id/audio` | GET | аудио demo-проекта |
| `/:id/images/:file` | GET | изображение demo-проекта |
| `/:id/thumbnail` | GET | миниатюра demo-проекта |

### Render (`/api/render/*`, все требуют auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | POST | создать задание рендера (multipart: `audio`, `settings`, optional `projectId`) |
| `/` | GET | список последних render jobs пользователя (`hasOutput`, `outputExpiresAt`, `thumbnailUrl`, `projectName`) |
| `/:jobId` | GET | статус (queued/processing/done/error/cancelled, 0–100%, queuePosition) |
| `/:jobId/download` | GET | скачать готовое видео |
| `/:jobId/thumbnail` | GET | скачать миниатюру рендера (jpeg) |
| `/:jobId/output` | DELETE | удалить output-файл рендера (без удаления job записи) |
| `/:jobId` | DELETE | отменить задание |

### Admin (`/api/admin/*`, требует `auth + role=admin`)
| Endpoint | Метод | Описание |
|---|---|---|
| `/users` | GET | список пользователей |
| `/users/:userId/ban` | PATCH | бан/разбан |
| `/users/:userId` | DELETE | удалить пользователя |
| `/render-policy` | GET/PUT | получить/изменить render policy |
| `/render-policy/rollback` | POST | откат render policy по `historyId` |
| `/storage-policy` | GET/PUT | получить/изменить storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) |
| `/storage-policy/rollback` | POST | откат storage policy по `historyId` |
| `/users/:userId/storage/recalculate` | POST | форс-пересчёт storage usage пользователя |
| `/backup/request` | POST | отправить одноразовый код подтверждения backup на email админа |
| `/backup/create` | POST | создать backup snapshot (`db.sqlite + uploads`, без `outputs`) по коду |

### Storage (`/api/storage/*`, требует auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/me` | GET | текущее usage пользователя (`total`, `projectMedia`, `renderOutputs`, `reserved`, `%`, nearLimit/exceeded) |

### Прочее
| Endpoint | Описание |
|---|---|
| `GET /api/config` | палитры, список эффектов и публичные `renderPreflight` capabilities |
| `GET /api/health` | `{ ok: true }` |
| `GET /api/readiness` | readiness-проверки: DB, writable dirs, ffmpeg, worker heartbeat |

### Security headers (backend)
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (ограничения capability; разрешены только необходимые для приложения на `self`)
- `Content-Security-Policy` включён в production (в dev отключён для удобства разработки)

---

## 10. Горячие клавиши

| Клавиша | Действие |
|---|---|
| `Space` | Play / Pause |
| `F` | Fullscreen |
| `R` | Start / Stop recording |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` | Redo |
| `Ctrl+D` | Дублировать активный слой |
| `Delete` | Удалить активный слой |
| `Ctrl+S` | Сохранить проект |

---

## 11. Шрифты

### Системные (7)
Arial, Impact, Georgia, Times New Roman, Courier New, Verdana, Trebuchet MS

### Google Fonts (12)
Roboto, Open Sans, Lato, Poppins, Raleway, Playfair Display, Quicksand, Abril Fatface, Pacifico, Orbitron, Press Start 2P, Dancing Script

Загрузка динамическая при создании текстового слоя. Кэш готовности шрифта через `document.fonts.check()`.

---

## 12. Темы (4)

| ID | Описание |
|---|---|
| `standard` | Тёмная тема по умолчанию |
| `light` | Светлая |
| `blue` | Синие акценты |
| `ultra-black` | Высококонтрастная тёмная |

Хранится в `localStorage` (`ml_theme`), применяется через `data-theme` атрибут на `<html>`.

---

## 13. Локализация

- Языки: **EN**, **RU** (по **543** ключей в `translations.en` / `translations.ru`, набор совпадает)
- Автодетект: `navigator.language.startsWith('ru')`
- Хранится в `localStorage` (`ml_lang`)
- Переключение в TopBar

---

## 14. Undo / Redo

- Max 50 снимков состояния
- Snapshot содержит: `layers`, `backgroundColor`, `sensitivity`, `smoothing`, `aspectRatio`, `transform`
- Дебаунс 400ms на визуальные изменения
- `Ctrl+Z` / `Ctrl+Y`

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
| Layer timeline | startTime/endTime для включения слоя в нужный момент |

---

## 16. База данных (SQLite)

| Таблица | Поля |
|---|---|
| `users` | id, email, passwordHash, role, banPermanent, bannedUntil, emailVerified, verification/reset fields, createdAt |
| `projects` | id, userId, isDemoProject, name, settings (JSON), audioPath, audioFileName, thumbnailPath, createdAt, updatedAt |
| `renderJobs` | id, userId, projectId, status, progress, retryCount, error/errorCode, outputPath, thumbnailPath, estimatedOutputBytes, createdAt, completedAt |
| `renderPolicy` + `renderPolicyHistory` | активная render policy + история версий (rollback) |
| `storagePolicy` + `storagePolicyHistory` | активная storage policy + история версий (rollback) |
| `userStorageStats` | агрегированные байты пользователя: projectMedia, renderOutputs, total, updated/recalculated |

---

*Документ обновлён 2026-05-03 на основе анализа кода. При изменении функционала — обновлять здесь.*

---

## 17. Roles, Bans, Admin Panel (2026-05-03)

Кратко:
- Добавлены роли `user` и `admin`.
- Добавлены временные и вечные баны пользователя.
- Для admin добавлен маршрут **`/admin`** со списком пользователей, баном (время/навсегда), разбаном и удалением пользователя.
- Для admin добавлена секция управления render policy: сохранение, откат к одной из 5 последних версий, отображение ENV caps.
- Для admin добавлена секция управления storage policy: `maxStorageBytesPerUser` + `warnAtPercent`, история версий и rollback.
- Для admin добавлена секция backup: запрос OTP-кода на email и ручной запуск backup snapshot (`db.sqlite + uploads`, без `outputs`).
- В поле storage policy (bytes) в UI показывается подсказка перевода введённого значения в `GB` и `MB`.
- Для admin нет bypass-режима рендера: действуют те же ограничения policy, что и для остальных пользователей.

Подробно:
- см. `docs/ADMIN_ROLES_AND_BANS.md`.
