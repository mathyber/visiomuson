# Переделка локального рендера (offline export) — план

Last updated: 2026-05-05

## Контекст

Локальный рендер видео (кнопка **Local export** в `ExportPanel`) — это offline-pipeline на базе **WebCodecs**: декодируем аудио, прогоняем через анализ, отрисовываем кадры на `OffscreenCanvas`, кодируем `VideoEncoder` + `AudioEncoder`, муксируем через `mp4-muxer` / `webm-muxer`, отдаём готовый `Blob`.

Сейчас этот pipeline:

- **Зависает страницу** — главный поток несколько секунд занят анализом аудио и копиями буферов.
- **Падает браузер** на длинных треках (>3–4 мин) и/или больших разрешениях/качестве — упираемся в RAM.

Цель: рендерить локально **минимум 5 минут видео на любом адекватном железе**, не блокируя UI и не падая.

> **Что НЕ трогаем:** функция **«Запись»** (`startRecording`/`stopRecording` в `useRenderAndRecording.ts`, `VideoRecorder.ts`, `MediaRecorder` через `canvas.captureStream`) — это **отдельная фича для записи микрофона / системного звука / live-исполнения**, не связанная с offline-экспортом. В этом документе она не затрагивается.

---

## 1. Текущая архитектура (что есть сейчас)

```
[Main thread — OfflineRenderer.ts → startOfflineRender]
  decodeAudioData (синхронно блокирует)
  ↓
  resampleTo48k через OfflineAudioContext (блокирует)
  ↓
  mixToMono (копия)
  ↓
  analyzeFrames — FFT_SIZE × totalFrames в main thread
                  (yield каждые 200 кадров — недостаточно)
  ↓
  pickMp4ExportCodecs (быстро)
  ↓
  spawn OfflineRenderWorker, postMessage('init', OffscreenCanvas)
  ↓
  await 'ready'
  ↓
  цикл preroll — postMessage('preroll') × range.startFrame
  ↓
  postMessage('audioPCM', left, right)  ← всё аудио целиком, transferable
  ↓
  цикл frame — postMessage('frame', frameIndex, audioData) × range.totalFrames
                (yield каждые 120 — main thread, но воркер отстаёт → очередь postMessage растёт)

[OfflineRenderWorker.ts]
  init → создаёт VideoEncoder, AudioEncoder, ArrayBufferTarget, Mp4Muxer/WebmMuxer
  ↓
  ждёт 'frame' / 'audioPCM' / 'preroll' через self.onmessage
  ↓
  на каждый 'frame': renderScene → new VideoFrame → videoEncoder.encode (без backpressure)
  ↓
  на 'audioPCM': encode сразу всё аудио, audioReady = true
  ↓
  когда framesEncoded === totalFrames: videoEncoder.flush, tryFinalize
  ↓
  muxer.finalize → muxer.target.buffer (вся видеодорожка в RAM)
  ↓
  postMessage('complete', buffer transferable)

[Main thread снова]
  new Blob([buffer]) → URL.createObjectURL → triggerDownload
```

### 1.1. Memory hotspots (грубые оценки на 5 мин стерео 60 fps)

| Источник | 1080p high | 4K ultra |
|---|---|---|
| `getAudioBufferSnapshot` копия `AudioBuffer` (`AudioSourceManager.ts:53`) | ~115 МБ | ~115 МБ |
| `Float32Array(getChannelData(ch))` внутри snapshot | +115 МБ | +115 МБ |
| `resampleTo48k` через `OfflineAudioContext` | +115 МБ | +115 МБ |
| `mixToMono` (`OfflineRenderer.ts:80`) | +57 МБ | +57 МБ |
| `frameDataList: AudioData[]` (FFT/spectrum/waveform для всех кадров) | ~80–150 МБ | ~150–250 МБ |
| Очередь `postMessage('frame')` × 18 000 | сотни МБ | до 1+ ГБ |
| `ArrayBufferTarget` muxer.target.buffer | ~300 МБ | ~600–1500 МБ |
| `fastStart: 'in-memory'` mp4-muxer (`OfflineRenderWorker.ts:485`) | +индексы | +индексы |
| `videoEncoder.encodeQueueSize` без контроля | переменно | переменно |
| **Peak RSS вкладки (грубо)** | **~1 ГБ** | **2–4+ ГБ** |

Лимит вкладки в Chromium ≈ 4 ГБ → на 4K ultra мы стабильно упираемся, на 1080p близки к лимиту → GC-stalls и падение.

### 1.2. CPU/UI-блокировки в main thread

В `OfflineRenderer.ts → startOfflineRender()` всё это происходит **до** того, как воркер хоть раз отрисует кадр:

```typescript
// 1. decode → 2. resample → 3. analyzeFrames(...) — 18 000 итераций FFT
// затем цикл postMessage('frame') × 18 000 без backpressure
```

- `analyzeFrames` yield'ит раз в 200 кадров → ~90 yields на 5 мин, между ними тяжёлая FFT-работа → микро-зависания UI 50–200 мс.
- `OfflineAudioContext.startRendering()` — длительная блокирующая операция (на 5 мин стерео — секунды CPU без yield).
- Цикл `worker.postMessage` отрабатывает за ~секунду; воркер физически не успевает обрабатывать → сообщения копятся в V8 message-loop'е (десятки–сотни МБ накладных).
- `setLocalRenderState({ ... framesEncoded ... })` — React-render на каждый кадр (18 000 раз).

### 1.3. UX-проблемы

- **Нельзя отменить** локальный рендер. Если пошло «не туда» — закрытие вкладки.
- Прогресс «N/Total» без ETA, без подсказки «можно ли работать с другими вкладками».
- При OOM-падении пользователь не понимает, что произошло.

---

## 2. Целевая архитектура

Перенести в браузер серверный pattern (`docs/RENDER_PIPELINE.md`), плюс использовать FSA API для прямой записи на диск.

```
[Main thread — OfflineRenderer.ts]
  resolveAudioFile / pick AudioBuffer
  ↓
  (опц.) window.showSaveFilePicker() → FileSystemWritableFileStream
  ↓
  spawn 1 OfflineRenderWorker:
    postMessage('init', {
      sourceArrayBuffer | audioBufferTransferables,
      settings, range, fileStream?,   ← всё transferable
    })
  ↓
  ждёт 'progress' / 'finalizing' / 'complete' / 'cancelled' / 'error'
  ↓
  при 'cancel' от UI → postMessage('cancel')

[OfflineRenderWorker — единственный воркер, делает всё]
  decode (AudioContext) → resample → free decoded
  ↓
  warmup stateful effects (если range.startFrame > 0)
  ↓
  StreamingAudioAnalyzer (stateful, frame-by-frame, NO предвычисления)
  ↓
  per-frame loop:
    1. analyze(frameIdx) — один кадр FFT, не хранит
    2. renderScene(audioData) на OffscreenCanvas
    3. videoEncoder.encode(VideoFrame) + frame.close()
    4. while (videoEncoder.encodeQueueSize > MAX) await microtask drain
    5. emit progress (throttled ≤10 Hz)
    6. периодически: encode audio chunk на текущий N-секундный окно
    7. checkCancelled()
  ↓
  finalize: videoEncoder.flush, audioEncoder.flush, muxer.finalize
  ↓
  muxer.target — это FileSystemWritableFileStreamTarget или buffered StreamTarget
  ↓
  close FileSystemWritableFileStream → файл готов на диске
```

Главная идея: **никаких больших буферов в RAM**, всё течёт.

---

## 3. План изменений по файлам

Разбит на P0 / P1 / P2.

### P0 — обязательные изменения, решающие основную проблему

#### 3.1. `frontend/src/offline/OfflineRenderWorker.ts` — переписать архитектуру воркера

**Цель:** воркер делает всё сам (decode → resample → analyze → render → encode → write). Main thread становится тонким.

**Конкретные изменения:**

1. **Заменить `ArrayBufferTarget` на гибридный target.**
   - Если в `init` пришёл `FileSystemWritableFileStream` → использовать `FileSystemWritableFileStreamTarget` (`mp4-muxer` 5.2.2 / `webm-muxer` 5.1.4 поддерживают ✅).
   - Иначе → `StreamTarget({ chunked: true, chunkSize: 16 * 1024 * 1024, onData(data, position) })` со сборкой `Uint8Array`-чанков в массив, в конце склеиваем в `Blob`.
   - Поменять `fastStart: 'in-memory'` → **`fastStart: 'fragmented'`** для FSA-stream (fragmented MP4 не накапливает индексы в RAM, валиден, открывается во всех современных плеерах). Для Blob-fallback можно оставить `'in-memory'`, если файл небольшой; для длинных треков лучше `'fragmented'`.

2. **Внутренний backpressure encoder'ов** перед `videoEncoder.encode()`:
   ```typescript
   const MAX_VIDEO_QUEUE = 8;
   while (videoEncoder.encodeQueueSize > MAX_VIDEO_QUEUE) {
     await new Promise<void>(r => setTimeout(r, 0));
   }
   videoEncoder.encode(frame, { keyFrame });
   frame.close();
   ```
   Аналогично для `audioEncoder` (порог можно выше, ~32).

3. **Перевести pipeline в pull-режим внутри воркера:**
   - В `init` приходит `audioSource: ArrayBuffer | AudioBufferTransferable` + `range`.
   - Воркер сам делает `decodeAudioData` → `resampleTo48k` → `mixToMono` → освобождает оригиналы.
   - Воркер запускает свой собственный цикл: `for (let i = range.startFrame; i < range.endFrame; i++) { analyze(i); render(); encode(); }`.
   - Main thread **больше не шлёт кадры**, только получает `progress` / `complete` / `error` / `cancelled`.
   - Это **сразу убивает** проблему «postMessage очередь» — её просто нет.

4. **`StreamingAudioAnalyzer` — построчный анализ:**
   - Использует `createAnalyzerState()` + `analyzeFrameFromSamples()` из `shared/audioAnalysis.ts` (уже существует, ничего нового делать не нужно).
   - На каждый `i` берёт окно из `mono` буфера, гонит через `analyzeFrameFromSamples` → возвращает один `AudioData`. После использования — **не хранит**.
   - Никакого `frameDataList: AudioData[]` больше нет.

5. **Сегментация preroll:** для preroll-кадров (если `range.startFrame > 0`) делать тот же `analyze + renderScene`, но **без** `videoEncoder.encode`. Главное — частая проверка cancellation.

6. **Cancellation через флаг:**
   - Main thread шлёт `{ type: 'cancel' }`.
   - Воркер ставит `cancelled = true`, выходит из цикла, ничего не финализирует, закрывает FSA-stream через `.abort()` (или `.close()` + удаление файла), постит `{ type: 'cancelled' }`.
   - Чек делается каждые ~30–60 кадров и в начале каждой await-точки.

7. **Throttle прогресса:** вместо `postMessage('progress')` на каждый кадр — раз в **100 мс** (`if (now - lastProgressMs >= 100) postMessage(...)`).

8. **Watermark canvas создаётся один раз** в `init` (сейчас создаётся каждый кадр в `renderScene` — мелочь, но 60 раз в секунду `new OffscreenCanvas` + 12 `new Path2D` лишние GC).

#### 3.2. `frontend/src/offline/OfflineRenderer.ts` — упростить до тонкого координатора

**Цель:** 90% логики уехало в воркер. Здесь остаётся:

1. Получить `source: File | AudioBuffer` (как сейчас).
   - Если `AudioBuffer` → конвертировать в transferable: для каждого канала `getChannelData(ch).buffer.slice()` (один раз).
   - Если `File` → `await source.arrayBuffer()` как transferable.
2. *(новое, опционально)* Запросить `FileSystemFileHandle` через `window.showSaveFilePicker(...)`. Получить `FileSystemWritableFileStream`. Передать в воркер как transferable.
3. Подобрать MP4 codec (как сейчас, через `pickMp4ExportCodecs`).
4. Спавнить воркер, постить **один** `init` со всем нужным. Ждать `complete`/`cancelled`/`error`.
5. Вернуть `cancel()` вызывающей стороне — для UI.

**Удалить из main thread:** `analyzeFrames`, `resampleTo48k`, `mixToMono`, цикл `postMessage('frame')`, цикл `postMessage('preroll')`, `postMessage('audioPCM')`. Эти ~150 строк уезжают в воркер.

#### 3.3. `frontend/src/components/ExportPanel.tsx` + `RenderModePanel.tsx` — UI

1. **Чекбокс «Сохранить прямо на диск»** (или просто всегда пытаться FSA, если поддерживается):
   - Показывается только если `'showSaveFilePicker' in window`.
   - При клике Export — сначала диалог сохранения файла, потом рендер.
   - Если FSA не доступен (Firefox, Safari) — обычное поведение (Blob → `triggerDownload` в конце).
2. **Кнопка «Отменить»** во время `localRenderState.phase === 'rendering' | 'finalizing'`. Сейчас её просто нет.
3. **Прогресс с ETA:** `framesEncoded / totalFrames` + время начала → `(remaining / fps_actual)` сек. Сильно упрощает ожидание.
4. **Подсказка** при выборе 4K + ultra + длинный трек: «Это потребует ~X ГБ свободного места. Рекомендуем включить запись на диск».

#### 3.4. `frontend/src/hooks/useRenderAndRecording.ts`

1. В `handleLocalExport` добавить шаг `showSaveFilePicker()` (если доступен) и передавать `FileSystemWritableFileStream` в `startOfflineRender`.
2. Передать наружу `cancelLocalExport` (вызывает `worker.postMessage({ type: 'cancel' })`, потом через таймаут `worker.terminate()`).
3. **Не передавать `getAudioBufferSnapshot()` целиком** — использовать ссылку на `AudioBuffer` напрямую, и пусть воркер сам через `audioBuffer.getChannelData(0).buffer.slice(...)` получает transferable. Это убирает один из дублей памяти. Альтернатива: завести у `AudioSourceManager` метод `acquireAudioBufferTransferable()`, который отдаёт каналы как `Float32Array` без полной копии (если редактор гарантирует, что не будет менять буфер во время рендера).

#### 3.5. `frontend/src/components/RenderStatusContext.tsx`

Расширить `LocalRenderState`:

```typescript
export type LocalRenderState =
  | { phase: 'idle' }
  | { phase: 'preparing' }                                             // новое
  | { phase: 'rendering'; framesEncoded: number; totalFrames: number; etaSec?: number }
  | { phase: 'finalizing' }                                            // новое (flush+muxer)
  | { phase: 'done' }
  | { phase: 'cancelled' }                                             // новое
  | { phase: 'error'; message: string };
```

И добавить `cancelLocalRender: () => void` в контекст.

#### 3.6. i18n (`frontend/src/i18n/index.tsx`)

Добавить ключи EN + RU:

- `localExportSaveToDisk` — «Сохранить на диск» / «Save to disk»
- `localExportCancel` — «Отменить» / «Cancel»
- `localExportEta` — «Осталось ~{eta}» / «~{eta} left»
- `localExportFinalizing` — «Финализация…» / «Finalizing…»
- `localExportCancelled` — «Отменено» / «Cancelled»
- `localExportLargeFileHint` — «Длинный 4K-рендер потребует много RAM. Рекомендуем включить запись на диск.» / «Long 4K renders need a lot of RAM. We recommend enabling save-to-disk.»

---

### P1 — улучшения для совсем длинных треков и для UX

#### 3.7. Сегментированный output

Для треков >10 мин повторить серверный pattern:
- Делить на 60-секундные сегменты.
- Каждый — отдельный фрагмент в **fragmented MP4**.
- Пользователь может прервать рендер и получить уже готовую часть (fragmented MP4 валиден на любой границе фрагмента).

Без полноценного сегментированного flow это можно получить «бесплатно», просто включив `fastStart: 'fragmented'` (см. 3.1). Pause/resume — отдельная задача.

#### 3.8. Pre-decoded `ImageBitmap` в transferable

Сейчас воркер сам fetch'ит data URL слоёв-картинок (`syncImageBitmaps`). На больших изображениях это блокирует воркер на десятки мс. Вынести в main thread `createImageBitmap(blob)` и передать готовый `ImageBitmap` в воркер (transferable). Не критично, но ускоряет старт рендера.

#### 3.9. Multi-thread render для мощных машин

`navigator.hardwareConcurrency >= 4` → запускать 2 render-worker'а, каждый рендерит свою половину диапазона; muxer-worker склеивает. Та же модель `runPreSimulation + renderSegmentToFile` что в `backend/src/render/worker.ts`. Имеет смысл, только когда CPU реально ограничивает скорость (1080p60 H.264 software на современном лаптопе обычно 30–60 fps в одном воркере, т.е. рендер 5 мин укладывается в 5–10 мин — обычно достаточно).

**Не делать сразу** — это 200+ строк сложного кода (pre-simulation, reorder buffer). Сначала P0, измерить, потом решать.

---

### P2 — оптимизация-полировка

- Освободить watermark `OffscreenCanvas` (создавать 1 раз).
- В `renderScene` `pulseCropCache` уже работает; `postFxCanvas` / `workingCanvas` пересоздаются только при изменении resolution — на одном проекте никогда. Ок.
- Прогрев `videoEncoder.configure(...)` — рассмотреть `hardwareAcceleration: 'prefer-hardware'` для AVC fallback (сейчас VP9 в `prefer-software`).
- Persisted resume через **OPFS** (`navigator.storage.getDirectory()`): при неожиданном падении/перезагрузке вкладки сохранять промежуточные сегменты, продолжать с последнего. Сложно, но для очень длинных треков (>15 мин 4K) — единственный надёжный способ.

---

## 4. Эффект (грубо, на 5 мин 1080p60 high)

| Метрика | Сейчас | После P0 |
|---|---|---|
| Peak RAM main thread | 300–600 МБ | <50 МБ |
| Peak RAM worker | 600–1500 МБ | ~150–250 МБ (rolling buffer 8 frames + аудио + canvas) |
| Размер выходного файла, который держится в RAM | 100% | 0 (FSA) или ~16 МБ chunk (StreamTarget) |
| UI заблокирован | да, на 1–3 сек × несколько раз | нет (всё в воркере) |
| Возможность отмены | нет | есть |
| Лимит длительности | ~3–4 мин 1080p60 на 8 ГБ ноуте | 30+ мин 4K@60 при FSA, ограничен только местом на диске |

---

## 5. Порядок имплементации

| PR | Уровень | Содержание |
|---|---|---|
| **PR1** | P0 | Переделать `OfflineRenderWorker.ts` + `OfflineRenderer.ts`: pull-pipeline в воркере, decode/resample/analyze внутри воркера, `StreamTarget` сборка чанков в Blob, `fastStart: 'fragmented'`, throttled progress, queue backpressure через `videoEncoder.encodeQueueSize`. UI пока без изменений (download Blob как раньше). Это уже даёт ~90% эффекта. |
| **PR2** | P0 | Опциональный `showSaveFilePicker` → `FileSystemWritableFileStreamTarget` в воркере. Feature-detect для Safari/Firefox. |
| **PR3** | P0 | Cancel-кнопка + расширенный `LocalRenderState` + ETA + ворнинги для тяжёлых пресетов. i18n EN+RU. |
| **PR4** | P1 | Pre-decoded `ImageBitmap` в transferable; warmup для stateful-эффектов в начале range (если стартуем не с 0); сегментированный output. |
| **PR5** | P2 | Multi-worker рендер для мощных машин; OPFS-resume. |

---

## 6. Что обязательно проверить перед мерджем

- **Кросс-браузер:**
  - Chrome/Edge desktop: FSA + WebCodecs ✅
  - Firefox 138+: WebCodecs ✅, FSA ❌ → fallback на Blob
  - Safari 17+: WebCodecs частично ✅ — нужно тестить codec config (особенно AAC + AVC). У `OfflineRenderer.ts` уже есть feature-detect через `pickMp4ExportCodecs` → расширить.
- **Дневник памяти:** запускать на длинном треке (5/10/15 мин) и снимать `performance.memory.usedJSHeapSize` в воркере раз в секунду; убедиться, что не растёт линейно.
- **Совместимость fragmented MP4:** проверить, что выходной mp4 открывается в QuickTime / VLC / Premiere / DaVinci Resolve / медиа-просмотрщике Windows. Fragmented MP4 — стандарт, но для совместимости в Blob-fallback можно оставить `fastStart: 'in-memory'`, а в FSA — `'fragmented'`.
- **Cancel mid-flight:** проверить, что после `cancel` нет утечек: воркер terminate'ится, FSA stream `.abort()` или удаление файла, муксер не падает с unhandled rejection.
- **`MAX_VIDEO_QUEUE`:** подобрать опытно. `videoEncoder.encodeQueueSize` лучше держать ≤8. Серверный default `MAX_INFLIGHT_FRAMES=60` — это про raw RGBA в reorder buffer, у нас другой контекст (VideoFrame'ы GPU-side, дёшево).
- **Fragmented MP4 + AAC sample alignment:** проверить, что AAC chunks (1024 samples) корректно ложатся в timestamp grid. `firstTimestampBehavior: 'offset'` сейчас уже стоит — оставить.
- **Длительность от end-frame:** в новом цикле финализация — это просто `await videoEncoder.flush()` после последней итерации, без `if (framesEncoded === totalFrames) flush()` логики.
- **Warmup для stateful-эффектов** (smoke, fire, particles): если `range.startFrame > 0`, нужно отрисовать N preroll-кадров до start, чтобы trail и particles были в правильном состоянии. Это уже частично есть в `OfflineRenderer.ts` через `'preroll'`, нужно перенести в воркер.

---

## 7. Что **не** делается в этой переделке

- **Функция «Запись»** (`VideoRecorder` + `MediaRecorder` + `canvas.captureStream` в `useRenderAndRecording.ts → startRecording/stopRecording`) — отдельная фича для записи микрофона / системного звука / live-исполнения. Имеет другую модель (real-time, drop-кадры допустимы, нет offline-анализа аудио). Не связана с offline export'ом и в данной переделке не затрагивается.
- **Серверный рендер** (`POST /api/render`) — у него своя архитектура (`backend/src/render/worker.ts`, `frameWorker.ts`), описанная в `docs/RENDER_PIPELINE.md`. Этот документ просто заимствует у неё идеи (backpressure, segment-style streaming).
- **Кодеки**: остаёмся на текущих H.264 (AVC) + AAC для MP4 и VP9 + Opus для WebM-fallback. AV1 / HEVC — потенциальная P2-задача, не в скоупе.
