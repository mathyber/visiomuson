# MusicLights — Полный список функционала (для тестирования)

> Документ описывает **текущее состояние** приложения на дату 2026-03-28.
> Используется как основа для регрессионного тестирования перед внесением новых изменений.

---

## 1. Общее описание

MusicLights — веб-приложение для создания аудиореактивной визуализации и экспорта видео.

**Стек:**
- Frontend: React + TypeScript (Vite)
- Backend: Fastify + SQLite
- Shared: эффекты и утилиты, используются на клиенте и сервере

**Три контекста рендеринга (все должны давать одинаковый результат):**
| Контекст | Файл |
|---|---|
| Live preview (RAF, main thread) | `frontend/src/visualizer/VisualizerEngine.ts` |
| Local recording (Web Worker) | `frontend/src/visualizer/VisualizerWorker.ts` |
| Server export (napi-rs/canvas) | `backend/src/render/renderer.ts` |

---

## 2. UI — Компоненты и контролы

### 2.1 TopBar
- Название проекта (редактируемое)
- Кнопки: New, Save, Load
- Список проектов (dropdown с удалением)
- Кнопки auth: Login / Register / Logout
- Выбор темы: `standard`, `light`, `blue`, `ultra-black`
- Выбор языка: `EN` / `RU`
- Баннер demo-режима + кнопка "Save as my copy"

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
- Добавление слоёв: Effect / Image / Text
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
- Чекбокс "Remove watermark" (требует auth, только server mode)
- Прогресс-бар (%)
- Сообщения об ошибке с кнопкой действия

### 2.8 EffectPickerModal
- Карточки всех 10 эффектов с анимированным превью
- Selector palette при создании
- Описание каждого эффекта

### 2.9 LayerOverlay
- Bounding box активного слоя
- Handles для crop (left, right, top, bottom)
- Drag-to-move
- Визуальный фидбэк в реальном времени

---

## 3. Слои — типы и поля

### 3.1 Общие поля (все слои)
| Поле | Тип | Диапазон |
|---|---|---|
| `id` | string | — |
| `visible` | boolean | — |
| `opacity` | number | 0–1 |
| `blendMode` | enum | `source-over`, `screen`, `lighter`, `multiply` |
| `transform` | EffectTransform | см. 3.4 |
| `cropLeft` | number | 0–1 |
| `cropRight` | number | 0–1 |
| `cropTop` | number | 0–1 |
| `cropBottom` | number | 0–1 |

### 3.2 Effect layer (`layerType: 'effect'`)
| Поле | Тип |
|---|---|
| `effect` | EffectName (10 вариантов) |
| `palette` | string |
| `customPalette` | string[] (hex) |

### 3.3 Image layer (`layerType: 'image'`)
| Поле | Тип | Описание |
|---|---|---|
| `imageDataUrl` | string | base64 |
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

### 3.5 Transform (на каждый слой и глобально)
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

## 4. Эффекты (10 штук)

| ID | Название | Реагирует на |
|---|---|---|
| `spectrum` | Spectrum Bars | frequencies, bass/mid/treble |
| `waveform` | Waveform | waveform array |
| `circular` | Circular Spectrum | frequencies (radial) |
| `neongrid` | Neon Grid | energy, beat |
| `hypnovortex` | Hypno Vortex | spectralCentroid, beatStrength |
| `colorsmoke` | Color Smoke | spectralFlux, energy |
| `fire` | Fire | energy, bass |
| `tunnelribbons` | Tunnel Ribbons | energy, presence |
| `testeffect` | Test Effect | все поля |
| `audiofields` | Audio Fields Demo | все поля (отладочный) |

---

## 5. Палитры

**6 встроенных:**
- `neon`, `ocean`, `fire`, `forest`, `synthwave`, `mono`

**Кастомная палитра:** произвольный массив hex-цветов (создаётся в UI).

**Сервер** может предоставлять дополнительные палитры через `GET /api/config`.

---

## 6. Аудио данные (AudioData)

| Поле | Описание |
|---|---|
| `frequencies` | 128 bin, 0–1 |
| `waveform` | 256 samples |
| `bass`, `mid`, `treble` | частотные полосы 0–1 |
| `subBass` | 20–60 Hz (kick drum) |
| `presence` | 2–5 kHz (вокал/гитара) |
| `air` | 10+ kHz (тарелки) |
| `spectralCentroid` | центр тяжести спектра 0–1 |
| `spectralFlux` | скорость изменения спектра 0–1 |
| `energy` | RMS 0–1 |
| `energySmoothed` | медленный RMS ~200ms |
| `isBeat` | boolean |
| `bpm` | оценочный BPM |
| `beatStrength` | 0–1 |
| `timeSinceLastBeat` | ms |
| `beatPhase` | 0–1 (фаза внутри удара) |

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
- Quality: high, ultra
- Прогресс: frames encoded
- Всё на устройстве, без сервера

### 8.3 Server Export
- Работает в любом браузере
- Загружает аудио + настройки на сервер
- Сервер рендерит и кодирует MP4
- Прогресс: polling API
- Чекбокс "Remove watermark" (требует auth)
- Скачивание с `/api/render/{jobId}/download`

### 8.4 Битрейты по умолчанию
| Разрешение | high | ultra |
|---|---|---|
| 720p | 8 Mbps | 16 Mbps |
| 1080p | 16 Mbps | 32 Mbps |
| 1440p | 24 Mbps | 48 Mbps |
| 4K | 40 Mbps | 80 Mbps |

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

### Projects (`/api/projects/*`, все требуют auth)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | GET | список проектов |
| `/` | POST | создать проект |
| `/:id` | GET | получить проект |
| `/:id` | PUT | обновить проект |
| `/:id` | DELETE | удалить проект + аудиофайл |
| `/:id/audio` | POST | загрузить аудио (multipart, max 500 MB) |
| `/demo` | GET | демо-проект (без auth) |

### Render (`/api/render/*`)
| Endpoint | Метод | Описание |
|---|---|---|
| `/` | POST | создать задание рендера |
| `/:jobId` | GET | статус задания (pending/processing/done/error, 0–100%) |
| `/:jobId/download` | GET | скачать готовое видео |

### Прочее
| Endpoint | Описание |
|---|---|
| `GET /api/config` | палитры и список эффектов |
| `GET /api/health` | `{ ok: true }` |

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

- Языки: **EN**, **RU** (по 183 ключа)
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
| Demo режим | демо-проект без auth, с баннером |
| Loop playback | повтор трека |
| Toast уведомления | автоскрытие ~3 сек |
| Layer drag-and-drop | сортировка в Sidebar |
| Aspect ratios | 5 пресетов: 16:9, 4:3, 1:1, 21:9, 9:16 |
| Preview resolutions | 360p, 480p, 720p, 1080p, 4K |
| Image auto-compress | при загрузке > 5 MB (WebP/PNG, несколько итераций) |
| Crop через overlay | drag handles в LayerOverlay |

---

## 16. База данных (SQLite)

| Таблица | Поля |
|---|---|
| `users` | id, email, passwordHash, createdAt |
| `projects` | id, userId, name, settings (JSON), audioPath, audioFileName, createdAt, updatedAt |
| `renderJobs` | id, status, progress, error, outputPath, createdAt |

---

*Документ сгенерирован автоматически на основе анализа кода. При изменении функционала — обновлять здесь.*
