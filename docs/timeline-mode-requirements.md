# Требование: Timeline Mode (временны́е рамки слоёв)

> Статус: **реализовано**
> Дата требований: 2026-04-05 · Дата завершения: 2026-04-06

---

## 1. Суть фичи

Новый режим проекта **Timeline Mode** позволяет назначить каждому слою временной интервал (начало / конец). В этом режиме под превью-канвасом появляется отдельная панель-таймлайн, где слои отображаются горизонтальными полосками; их можно тянуть и ресайзить. При рендере (локальном и серверном) слои вне своего интервала не рисуются.

---

## 2. Условия активации режима

| Условие | Поведение |
|---|---|
| Переключатель **выключен** | Режим неактивен; `startTime`/`endTime` у слоёв хранятся, но игнорируются везде |
| Переключатель **включён** + источник — **аудиофайл** | Режим полностью активен |
| Переключатель **включён** + источник — **микрофон / системный звук** | Переключатель disabled (визуально заблокирован), режим неактивен |
| Переключатель включён, затем пользователь **сменил источник** на mic/system | Переключатель становится disabled, режим неактивен до возврата к файлу |

---

## 3. Новые поля данных

### 3.1 `Layer` (добавить два поля)

```ts
startTime?: number | null;  // секунды от начала аудио; null / undefined = с начала
endTime?:   number | null;  // секунды; null / undefined = до конца аудио
```

**Семантика:**
- Оба `null`/`undefined` → слой виден всегда (поведение как сейчас).
- Только `startTime` задан → слой появляется в этот момент, исчезает в конце.
- Только `endTime` задан → слой виден с начала, исчезает в этот момент.
- Оба заданы → виден только в интервале `[startTime, endTime)`.
- Значения **не ограничены** длиной текущего трека (можно вытащить за границу).

### 3.2 `ProjectSettings` (добавить одно поле)

```ts
timelineMode?: boolean;  // default false
```

---

## 4. UI: переключатель в разделе «Проект»

**Место:** `Sidebar.tsx` → `<SidebarSection title={t('sectionProject')}>`, после контролов фона и соотношения сторон.

**Компонент:** существующий `<LabeledToggle>`.

**Логика:**
- `disabled` если `sourceType !== 'file'` (mic / display / none).
- При включении/выключении изменяет `projectSettings.timelineMode`.
- Не трогает `startTime`/`endTime` у слоёв при выключении.

**i18n ключи:**
- `timelineMode` — «Timeline mode» / «Режим таймлайна»
- `timelineModeHint` — «Available with audio file only» / «Доступно только с аудиофайлом»

---

## 5. UI: панель таймлайна под превью

Панель появляется **только** когда `timelineMode === true` и источник — файл.

### 5.1 Структура панели

```
┌─────────────────────────────────────────────────────┐
│ [resize handle — тянуть вверх/вниз для изменения]   │
│ [▼ collapse] [⊙ follow] │ 0:00  0:15  0:30  0:45   │  ← axis (sticky)
│ Имя слоя 1              │ ██████████████████         │
│ Имя слоя 2              │      ████████              │
│ ...                     │                            │
└─────────────────────────────────────────────────────┘
```

### 5.2 Поведение

- **Порядок слоёв** в панели — **обратный** относительно порядка слоёв в LayersSidebar: самый фоновый слой отображается снизу.
- **Ось X** — время. Масштаб = ширина панели / `duration`. Если трек не загружен, ось показывает условное время (0–60 с).
- **Зум** — Ctrl+колесо (или pinch трекпадом). Реализован через нативный `addEventListener('wheel', ..., { passive: false })` (React-обработчик не подходит — он пассивный и не позволяет вызвать `preventDefault`). Shift+колесо — горизонтальный скролл. Обычное колесо — вертикальный скролл.
- **Вертикальная сетка** — пунктирные линии на всю высоту треков, совпадающие с метками оси.
- **Playhead** — вертикальная линия, отражает `currentTime`; при клике/перетаскивании — seek. `e.preventDefault()` в mousedown предотвращает нативный drag браузера.
- **Блок слоя:**
  - Левый край (маркер `start`) → drag → изменяет `startTime`; нельзя уйти за 0.
  - Правый край (маркер `end`) → drag → изменяет `endTime`.
  - Перетаскивание середины → сдвигает оба значения; нельзя уйти левым краем за 0.
  - Минимальная длина — 0.1 с.
  - **Прилипание (snap):** при drag порог 8 px в пикселях экрана (масштабируется с зумом). Цели прилипания: метки временно́й сетки + `startTime`/`endTime` остальных слоёв. При движении блока целиком прилипает тот край (левый или правый), который ближе к цели; если ни один не попадает в зону — прилипания нет.
- **Клик** на строке слоя → выделяет его в LayersSidebar. Обратная связь: выделенный слой подсвечивается.
- **Вертикальный скролл** — при большом числе слоёв; правая панель скроллится нативно, левая (имена) синхронизируется программно через `scrollTop`.
- **Ось времени** — `position: sticky; top: 0`, всегда видна при вертикальном скролле.
- **Высота** — авто (до 8 строк), далее появляется скролл. Пользователь может изменить высоту, потянув за resize-handle сверху. Высота сохраняется в `localStorage('timeline-height')`.
- **Сворачивание** — кнопка с шевроном (▼/▲) в левом верхнем углу. Состояние сохраняется в `localStorage('timeline-collapsed')`. При сворачивании DOM остаётся смонтированным (используется `display: none`), чтобы не сбрасывать refs и эффекты.
- **Follow playhead** — кнопка-переключатель (LocateFixed / LocateOff) рядом с collapse. Когда активна — таймлайн автоскроллится, чтобы playhead оставался в поле зрения. Состояние в `localStorage('timeline-follow')`, по умолчанию включено.

### 5.3 Размещение в DOM

Компонент `LayerTimeline` вставлен в `App.tsx` между `<CanvasArea>` и `<PlayerBar>`, только при `timelineMode && sourceType === 'file'`.

### 5.4 Что НЕ менялось

- `TimelineBar` (существующий playback-seekbar в `PlayerBar`) остался без изменений.
- Левый и правый сайдбары не изменились структурно.
- Слои не скрываются и не перемещаются в LayersSidebar.

---

## 6. Логика рендера

### 6.1 Общее правило (все 4 контекста)

```
isLayerVisible(layer, currentTimeSeconds):
  if !timelineMode → true
  if layer.startTime != null && currentTimeSeconds < layer.startTime → false
  if layer.endTime   != null && currentTimeSeconds >= layer.endTime  → false
  return true
```

### 6.2 Где применяется

| Контекст | Файл | Статус |
|---|---|---|
| Live preview | `VisualizerEngine.ts` | ✅ |
| Local recording worker | `VisualizerWorker.ts` | ✅ |
| Local WebCodecs export | `OfflineRenderWorker.ts` | ✅ |
| Server video export | `renderer.ts` | ✅ |

`timelineMode` и `startTime`/`endTime` проброшены через все интерфейсы настроек.

### 6.3 Совместимость с partial render

Partial render (`renderStartSec` / `renderEndSec`) не является частью `timelineMode` и
работает независимо от него.

Правила:

- export range задаётся в абсолютном времени трека
- итоговый файл начинается с `0`, но `timelineMode` продолжает проверять слои по абсолютному времени исходного трека
- если `timelineMode === false`, export range всё равно режет итоговый export
- если `timelineMode === true`, export range дополнительно ограничивает уже существующую видимость слоёв

Пример:

- слой виден в `[40, 55)`
- export range = `[30, 45)`
- в итоговом файле слой появится на `10-й` секунде

Это поведение намеренное и нужно для совместимости layer timeline с partial render.

---

## 7. Чеклист затронутых файлов

### Данные / API
- [x] `frontend/src/api/client.ts` — `Layer` (+2 поля), `ProjectSettings` (+1 поле)
- [x] `backend/src/render/types.ts` — зеркалирует `Layer` и `ProjectSettings`
- [x] `backend/src/render/routes.ts` — `parseSettings()`: `startTime`, `endTime`, `timelineMode`
- [x] `backend/src/render/frameWorker.ts` — `timelineMode` в init-сообщении, `currentTimeSec` на каждый кадр
- [x] `backend/src/render/worker.ts` — передаёт `timelineMode` в worker

### Рендер
- [x] `frontend/src/visualizer/VisualizerEngine.ts` — `isLayerVisible` в цикле; `setTimelineMode()`, `setCurrentTime()`
- [x] `frontend/src/visualizer/VisualizerWorker.ts` — то же; `currentTime` приходит с каждым audioData-сообщением
- [x] `frontend/src/offline/OfflineRenderWorker.ts` — то же, `currentTimeSec = frameIndex / fps`
- [x] `frontend/src/offline/OfflineRenderer.ts` — передаёт `timelineMode` в worker
- [x] `backend/src/render/renderer.ts` — то же

### UI
- [x] `frontend/src/components/Sidebar.tsx` — переключатель в секции «Проект»
- [x] `frontend/src/components/LabeledToggle.tsx` — добавлен prop `hint` (тултип при disabled)
- [x] `frontend/src/components/LayerTimeline.tsx` — новый компонент
- [x] `frontend/src/App.tsx` — состояние `timelineMode`, sync в рендер, вставка `<LayerTimeline>`
- [x] `frontend/src/i18n/index.tsx` — ключи `timelineMode`, `timelineModeHint`, `hideTimeline`, `showTimeline`, `followPlayhead`
- [x] `frontend/src/styles.css` — стили `.lt__*`, `.lt-wrap`
- [x] `frontend/src/components/ExportPanel.tsx` — optional export range `От` / `До` (`m:ss`, `h:mm:ss`, plain seconds)

---

## 8. Решения по спорным вопросам

1. **Масштаб таймлайна** — реализован. Ctrl+колесо / pinch = зум; Shift+колесо = горизонтальный скролл; обычное колесо = вертикальный скролл. Нативный `{ passive: false }` listener обходит ограничение пассивных React-обработчиков.
2. **Высота строки слоя** — фиксированная 28 px.
3. **Touch-поддержка** — не реализована (только mouse events).
4. **Сохранение `timelineMode`** — сохраняется в `ProjectSettings`, синхронизируется с сервером.
5. **Минимальная длина блока** — 0.1 с; блок нельзя перетащить левее 0.

---

## 9. За рамками первой итерации (не реализовано)

- **Fade in / fade out** — плавное появление/исчезновение (требует `fadeIn`/`fadeOut` полей и интерполяции opacity через все 7 контекстов).
- **Несколько сегментов на слой** — массив `segments: [{start, end}]` вместо одной пары.
- **Touch / мобильный drag** — числовые инпуты «от / до» как fallback на маленьких экранах.
