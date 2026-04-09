# ТЗ: Улучшение серверного рендера

**Дата:** 2026-04-09  
**Сервер:** Xeon 4×2.60 GHz · 8 GB RAM · 50 GB NVMe  
**Приоритет:** критический — текущий pipeline стабильно падал по OOM

**Статус реализации:** Этапы 1, 2, 3, 4, 5 — ✅ реализованы (2026-04-09).  
Не реализовано: задача 3.2 (ленивый аудиоанализ — `AudioData[]` всего трека по-прежнему в RAM).  
Актуальная архитектура: `docs/RENDER_PIPELINE.md`.

---

## 1. Исходное состояние: факты из кода

### 1.1. Текущий pipeline рендера

```
routes.ts → workerService.ts (DB queue)
              └─ childProcess.ts (fork)
                    └─ childRunner.ts
                          └─ worker.ts (runRenderJob)
                                ├─ decodeAudioFile → весь PCM в памяти
                                ├─ analyzeAudio → AudioData[] на каждый кадр
                                ├─ spawn ffmpeg (pipe stdin)
                                ├─ numWorkers = min(cpus-1, 6) → 3 воркера на Xeon 4-core
                                │    ├─ ThreadWorker[0] → chunk 0..1199
                                │    ├─ ThreadWorker[1] → chunk 1200..2399
                                │    └─ ThreadWorker[2] → chunk 2400..3599
                                │         ↓ postMessage(ArrayBuffer) без ограничения
                                └─ reorderBuffer: Map<frameIndex, Uint8Array>  ← NO LIMIT
                                      ↓ nextToWrite order
                                   ffmpeg stdin → MP4
```

### 1.2. Конкретные проблемные места в коде

| Файл | Строка | Проблема |
|---|---|---|
| `backend/src/render/worker.ts:156` | `Math.max(1, Math.min(os.cpus().length - 1, 6))` | → 3 воркера на Xeon 4-core |
| `backend/src/render/worker.ts:174` | `const reorderBuffer = new Map<number, Uint8Array>()` | нет лимита по size/bytes |
| `backend/src/render/worker.ts:83-93` | `analyzeAudio(pcm, ...)` | весь AudioData[] сразу в RAM |
| `backend/src/render/worker.ts:101-103` | `ssScale = quality === 'ultra' ? 2 : 1` | x4 пикселей, x4 RAM на кадр |
| `backend/src/render/workerService.ts:28` | `DEFAULT_CONCURRENCY = 2` | 2 параллельных job по умолчанию |
| `backend/src/render/workerService.ts:119-148` | `handleJobFailure` | ретраит ВСЕ ошибки, включая OOM |
| `backend/src/config.ts:28-31` | MAX_RENDER_WIDTH=3840, HEIGHT=2160 | допускает 4K на 8 GB VPS |
| `backend/src/render/preflightCapabilities.ts:21-23` | tier-detection | 8 GB / 4 CPU → `baseline`, но лимиты всё равно слабые |

### 1.3. Математика OOM при текущей схеме

**720p, 2 мин, 30fps, 3 воркера:**

```
Размер одного raw RGBA-кадра: 1280 × 720 × 4 = 3.5 MB
Всего кадров: 3600
Ситуация: воркер 0 рендерит chunk 0..1199 (самый медленный старт)
          воркеры 1 и 2 завершили свои chunks и ждут слива

reorderBuffer в пике:
  воркер 1: 1200 × 3.5 MB = 4.2 GB
  воркер 2: 1200 × 3.5 MB = 4.2 GB
  ИТОГО: ~8.4 GB → убивает процесс (8 GB VPS)
```

**1080p — не запускается вообще:**
```
1 кадр = 1920 × 1080 × 4 = 8.3 MB
Пиковый буфер: 1200 × 8.3 × 2 = ~20 GB  (>8 GB доступно)
```

---

## 2. Цель улучшений

**Не** «сделать рендер быстрее».  
**Да** — «сделать рендер стабильным, предсказуемым, с известным потолком RAM».

Целевые свойства после всех изменений:
- Рендер 720p30 длиной до 5 минут не падает по OOM
- Потребление RAM job-ом ограничено: **PCM (~55 MB) + окно активного сегмента** вместо PCM + AudioData[] всего трека + безлимитный reorderBuffer
- PCM остаётся в памяти целиком (mono 48kHz, 4 bytes/sample) — это ~11 MB/мин, устранимо только через streaming decode, что выходит за рамки данного ТЗ
- API остаётся отзывчивым во время рендера
- Тяжёлые проекты режутся preflight-ом до постановки в очередь
- Retry происходит только для реально временных ошибок

---

## 3. Этапы работ

---

## ЭТАП 1: Быстрая стабилизация (без переработки pipeline)

**Цель этапа:** перестать падать. Минимальные изменения с максимальным эффектом.  
**Файлы:** `config.ts`, `workerService.ts`, `renderPreflight.ts`, `preflightCapabilities.ts`

---

### Задача 1.1. Ужесточить конфигурационные лимиты

**Файл:** `backend/src/config.ts`

Изменить значения по умолчанию:

```typescript
// БЫЛО:
maxRenderWidth:        Number(process.env.MAX_RENDER_WIDTH  ?? 3840),
maxRenderHeight:       Number(process.env.MAX_RENDER_HEIGHT ?? 2160),
maxRenderFps:          Number(process.env.MAX_RENDER_FPS    ?? 60),
maxRenderVideoBitrate: Number(process.env.MAX_RENDER_VIDEO_BITRATE ?? 20_000_000),

// СТАЛО:
maxRenderWidth:        Number(process.env.MAX_RENDER_WIDTH  ?? 1280),
maxRenderHeight:       Number(process.env.MAX_RENDER_HEIGHT ?? 720),
maxRenderFps:          Number(process.env.MAX_RENDER_FPS    ?? 30),
maxRenderVideoBitrate: Number(process.env.MAX_RENDER_VIDEO_BITRATE ?? 6_000_000),
```

**Критерии приёмки:**
- Сервер отклоняет запросы на 1080p, 4K, 60fps без явной переменной окружения (через config-лимиты в routes.ts)
- Блокировка ultra — отдельно, в задаче 1.2 через preflight
- `.env.example` обновлён с документацией новых переменных

---

### Задача 1.2. Ужесточить preflight-лимиты для baseline-tier и добавить блок ultra

**Файлы:** `shared/renderPreflight.ts`, `backend/src/render/preflightCapabilities.ts`

#### 1.2.1. Ужесточить числовые лимиты baseline

**Файл:** `shared/renderPreflight.ts`

```typescript
// БЫЛО:
baseline: {
  maxRecommendedFps: 60,
  warnComplexityScore: 12,
  blockComplexityScore: 20,
  ...
}

// СТАЛО:
baseline: {
  maxRecommendedFps: 30,
  warnComplexityScore: 6,    // предупреждение раньше
  blockComplexityScore: 10,  // блок раньше
  ...
}
```

#### 1.2.2. Добавить поле allowUltraQuality в shared capabilities

**Файл:** `shared/renderPreflight.ts` — расширить интерфейс `RenderPreflightCapabilities`:

```typescript
export interface RenderPreflightCapabilities {
  // ... существующие поля ...
  allowUltraQuality: boolean;  // ← добавить
}
```

Обновить все три объекта в `RENDER_PREFLIGHT_CAPABILITIES`:

```typescript
baseline:  { ..., allowUltraQuality: false },
standard:  { ..., allowUltraQuality: false },
high:      { ..., allowUltraQuality: true  },
```

#### 1.2.3. Добавить проверку ultra в evaluateServerRenderPreflight

**Файл:** `shared/renderPreflight.ts`

```typescript
// До проверки fps:
if (input.quality === 'ultra' && !capabilities.allowUltraQuality) {
  return { level: 'blocked', reason: 'ultraDisabled', complexityScore };
}
```

Добавить `'ultraDisabled'` в `RenderPreflightReason`.

#### 1.2.4. Пробросить allowUltraQuality из env через backend capabilities

**Файл:** `backend/src/render/preflightCapabilities.ts`

```typescript
export function getRenderPreflightCapabilities(): RenderPreflightCapabilities {
  const base = RENDER_PREFLIGHT_CAPABILITIES[detectTier()];
  return {
    ...base,
    allow120Fps: base.allow120Fps && config.maxRenderFps >= 120,
    maxRecommendedFps: Math.min(base.maxRecommendedFps, config.maxRenderFps),
    allowUltraQuality: base.allowUltraQuality && (process.env.ALLOW_ULTRA_QUALITY === 'true'),
  };
}
```

**Критерии приёмки:**
- Средний проект (2 мин, 720p30, 3 слоя) проходит preflight со статусом `ok`
- Проект 1080p30, 2 мин блокируется на baseline tier
- Ultra качество блокируется без `ALLOW_ULTRA_QUALITY=true` в env
- `ALLOW_ULTRA_QUALITY=true` на high tier разблокирует ultra

---

### Задача 1.3. Ограничить параллелизм: 1 job на сервер

**Файл:** `backend/src/render/workerService.ts`

```typescript
// БЫЛО:
const DEFAULT_CONCURRENCY = 2;

// СТАЛО:
const DEFAULT_CONCURRENCY = 1;
```

**Критерии приёмки:**
- При двух одновременных запросах второй ожидает в очереди
- `RENDER_WORKER_CONCURRENCY=1` задокументировано в `.env.example`

---

### Задача 1.4. Отключить retry для детерминированных ошибок

**Файл:** `backend/src/render/workerService.ts`

Расширить `classifyErrorCode` и `handleJobFailure`:

```typescript
// Коды, которые НЕ надо ретраить — результат одинаков при любой попытке
const NON_RETRIABLE_CODES = new Set([
  'RENDER_OOM',
  'RENDER_IMAGE_NOT_FOUND',
]);

function handleJobFailure(jobId: string, err: unknown): void {
  const reason = String(err);
  const errorCode = classifyErrorCode(reason);

  // Детерминированные ошибки — сразу в terminal без retry
  if (NON_RETRIABLE_CODES.has(errorCode)) {
    persistPatch(jobId, {
      status: 'error',
      error: reason,
      errorCode,
    });
    return;
  }

  // Остальное — логика retry без изменений
  ...
}
```

Добавить проверку на SIGKILL в `classifyErrorCode`:

```typescript
if (t.includes('sigkill') || t.includes('killed')) return 'RENDER_KILLED';
```

`RENDER_KILLED` тоже добавить в `NON_RETRIABLE_CODES`.

**Критерии приёмки:**
- Job с OOM переходит сразу в `error` без повторных попыток
- Job с `RENDER_IMAGE_NOT_FOUND` не ретраится
- Сетевые ошибки и временные сбои ffmpeg по-прежнему ретраятся

---

### Задача 1.5. Ограничить число render workers внутри job

**Файлы:** `backend/src/config.ts`, `backend/src/render/worker.ts`

Единственный источник правды — `config.ts`. Worker.ts читает только через `config`.

**Шаг 1** — добавить в `config.ts`:
```typescript
renderFrameWorkers: Number(process.env.RENDER_FRAME_WORKERS ?? 1),
```

**Шаг 2** — изменить в `worker.ts:156`:
```typescript
// БЫЛО:
const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, 6));

// СТАЛО:
const numWorkers = Math.max(1, Math.min(os.cpus().length - 1, config.renderFrameWorkers));
```

Дефолт `1` означает однопоточный рендер. `process.env.RENDER_FRAME_WORKERS` в `worker.ts` напрямую не читать.

**Критерии приёмки:**
- По умолчанию рендерится один frame worker
- `RENDER_FRAME_WORKERS=3` в env возвращает старое поведение
- `.env.example` документирует переменную

---

## ЭТАП 2: Backpressure — главный engineering fix

**Цель этапа:** устранить корень проблемы — неограниченный `reorderBuffer`.  
**Файлы:** `backend/src/render/worker.ts`, `backend/src/render/frameWorker.ts`

---

### Задача 2.1. Реализовать bounded reorder buffer с backpressure

**Файл:** `backend/src/render/worker.ts`

**Механизм:** семафор на N токенов. Перед отправкой кадра worker забирает токен. Главный поток возвращает токен после записи кадра в ffmpeg.

#### 2.1.1. Константы

```typescript
// 1 кадр 720p RGBA = 3.5 MB. 60 кадров = 210 MB — приемлемо.
// При 1080p 1 кадр = 8.3 MB, 60 кадров = 500 MB — тоже приемлемо.
const MAX_INFLIGHT_FRAMES = Number(process.env.MAX_INFLIGHT_FRAMES ?? 60);
```

#### 2.1.2. Семафор (добавить перед созданием workers)

```typescript
let inflightTokens = MAX_INFLIGHT_FRAMES;
const tokenEmitter = new EventEmitter();
tokenEmitter.setMaxListeners(0);

function acquireToken(): Promise<void> {
  if (inflightTokens > 0) {
    inflightTokens--;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    tokenEmitter.once('release', function retry() {
      if (inflightTokens > 0) {
        inflightTokens--;
        resolve();
      } else {
        tokenEmitter.once('release', retry);
      }
    });
  });
}

function releaseToken(): void {
  inflightTokens++;
  tokenEmitter.emit('release');
}
```

#### 2.1.3. Worker слушает `acquireToken` перед отправкой кадра

В `frameWorker.ts` — добавить round-trip:  
Worker отправляет `{ type: 'requestToken', frameIndex }`.  
Главный поток отвечает `{ type: 'tokenGranted' }`.  
Worker рендерит кадр и отправляет `{ type: 'frame', ... }`.

```typescript
// frameWorker.ts — перед renderFrame():
function waitForToken(frameIndex: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const onMsg = (m: { type: string }) => {
      if (m.type === 'tokenGranted') {
        parentPort!.off('message', onMsg);
        resolve();
      }
    };
    parentPort!.on('message', onMsg);
    parentPort!.postMessage({ type: 'requestToken', frameIndex });
  });
}
```

#### 2.1.4. Главный поток — обработка `requestToken`

```typescript
w.on('message', (m) => {
  if (m.type === 'requestToken') {
    void acquireToken().then(() => {
      w.postMessage({ type: 'tokenGranted' });
    });
  } else if (m.type === 'frame') {
    reorderBuffer.set(m.frameIndex!, new Uint8Array(m.buffer!));
    frameEmitter.emit('frame');
  }
});
```

#### 2.1.5. После записи кадра в ffmpeg — возвращать токен

```typescript
// Внутри drain loop, после ffmpeg.stdin!.write(frame):
reorderBuffer.delete(nextToWrite);
nextToWrite++;
releaseToken();  // ← добавить
```

#### 2.1.6. При cancel/error — разблокировать все ожидающие workers

```typescript
// В finally/catch блоке:
inflightTokens = MAX_INFLIGHT_FRAMES;
tokenEmitter.emit('release');  // разбудить всех ожидающих
```

**Критерии приёмки:**
- Рендер 720p 5 мин не превышает `MAX_INFLIGHT_FRAMES × frameSize` RAM на reorderBuffer
- `ps aux` во время рендера показывает стабильное потребление памяти без роста
- Рендер завершается успешно (тот же итоговый файл, что без backpressure)
- Отмена (cancel) не зависает

---

## ЭТАП 3: Сегментный рендер (low-memory режим)

**Цель этапа:** зафиксировать потолок RAM независимо от длины трека. Устранить накопление AudioData[] в памяти.  
**Файлы:** `backend/src/render/worker.ts` — основная рефакторизация

Этот этап реализует **Вариант E** из `render-oom-analysis.md`.

---

### Задача 3.1. Разбить рендер на сегменты с отдельными ffmpeg-процессами

**Концепция:**

```
Трек 4 мин (7200 кадров, 30 fps)
→ Сегмент 1: кадры   0..899  (30 сек) → /tmp/job_xyz/seg_000.mp4 (без аудио)
→ Сегмент 2: кадры 900..1799            → /tmp/job_xyz/seg_001.mp4
...
→ Сегмент 8: кадры 6300..7199           → /tmp/job_xyz/seg_007.mp4
→ Финал: ffmpeg concat + audio mux      → output.mp4
```

#### 3.1.1. Константы сегментации

```typescript
// В worker.ts или config.ts:
const SEGMENT_DURATION_SEC = Number(process.env.RENDER_SEGMENT_DURATION_SEC ?? 30);
const SEGMENT_WARMUP_SEC   = Number(process.env.RENDER_SEGMENT_WARMUP_SEC   ?? 2);
```

Добавить в `config.ts`:
```typescript
renderSegmentDurationSec: Number(process.env.RENDER_SEGMENT_DURATION_SEC ?? 30),
renderSegmentWarmupSec:   Number(process.env.RENDER_SEGMENT_WARMUP_SEC   ?? 2),
```

#### 3.1.2. Структура сегмента

```typescript
interface RenderSegment {
  index: number;
  startFrame: number;       // первый полезный кадр
  endFrame: number;         // последний полезный кадр (не включительно)
  warmupStartFrame: number; // откуда начинать рендер (включая warmup)
  outputPath: string;       // /tmp/job_xyz/seg_000.mp4
}

function buildSegments(
  totalFrames: number,
  fps: number,
  segmentDurationSec: number,
  warmupSec: number,
  tmpDir: string,
): RenderSegment[]
```

#### 3.1.3. Рендер каждого сегмента

Каждый сегмент рендерится как отдельный вызов `renderSegment(segment, frameDataList, ...)`:

```typescript
async function renderSegment(
  segment: RenderSegment,
  frameDataList: AudioData[],  // весь список, но читаем только нужный диапазон
  settings: RenderSettings,
  signal?: AbortSignal,
): Promise<void>
```

Внутри — тот же ffmpeg spawn, но:
- без `-i audioFilePath` (аудио не добавляем в сегмент)
- без `-c:a` и `-b:a`
- выход в `segment.outputPath`

Warmup-кадры рендерятся, но в ffmpeg **не отправляются** (пропускаются после рендера).

#### 3.1.4. Передача состояния эффектов между сегментами

**Важно:** нельзя захватывать state во время рендера и передавать его «на лету» следующему сегменту — это не обеспечивает корректного continuity. Следует использовать тот же подход, что уже реализован в `worker.ts:209-340` для chunk-ов: **предварительная симуляция всего трека без canvas, до начала рендера**.

Алгоритм:

**Шаг 1 — pre-simulation pass (до запуска любого ffmpeg)**

```typescript
// Аналог chunkBoundaryStates / chunkWarmupStartStates из worker.ts
const segmentBoundaryStates: Array<Record<string, EffectState>> = [];
const segmentWarmupStartStates: Array<Record<string, EffectState>> = [];

// Прогнать все totalFrames через inst.tick() без canvas (только математика)
// Захватить состояния на:
//   - warmupStartFrame каждого сегмента → segmentWarmupStartStates[k]
//   - первом реальном кадре каждого сегмента → segmentBoundaryStates[k]
```

Это строго повторяет паттерн из существующего `worker.ts`. Переиспользовать функцию `createEffectInstance` и `inst.tick(frameData, ...)`.

**Шаг 2 — рендер сегмента**

Для каждого сегмента:
1. Восстановить `segmentWarmupStartStates[k]` → запустить warmup-кадры (в ffmpeg не пишем)
2. Восстановить `segmentBoundaryStates[k]` → запустить полезные кадры → пишем в ffmpeg

Это гарантирует, что частицы на стыке сегмента находятся в той же позиции, что и в сплошном рендере.

**Примечание:** если `hasStatefulEffects = false` — pre-simulation pass пропускается целиком, достаточно стандартного `WARMUP_FRAMES`.

#### 3.1.5. Финальная склейка через ffmpeg concat

```typescript
async function concatSegmentsWithAudio(
  segments: RenderSegment[],
  audioPath: string,
  outputPath: string,
  settings: Pick<RenderSettings, 'videoBitrate'>,
): Promise<void> {
  // 1. Записать concat.txt:
  //    file '/abs/path/to/seg_000.mp4'
  //    file '/abs/path/to/seg_001.mp4'
  //    ...
  // 2. Запустить ffmpeg:
  //    ffmpeg -f concat -safe 0 -i concat.txt
  //           -i audioPath
  //           -c:v copy        ← без перекодирования!
  //           -c:a aac -b:a 192k
  //           -shortest
  //           outputPath
}
```

**Важно:** `-c:v copy` работает только если все сегменты кодируются с одинаковыми параметрами: `libx264`, одинаковый `-preset`, одинаковый `-pix_fmt yuv420p`, одинаковый timebase.

#### 3.1.6. Очистка временных файлов

```typescript
async function cleanupSegments(tmpDir: string): Promise<void>
```

Вызывается:
- после успешной склейки
- в `finally`/`catch` блоке при ошибке или отмене

**Критерии приёмки:**
- Рендер 720p 5 мин завершается без OOM (при наличии backpressure из этапа 2)
- Итоговое видео идентично по длине и контенту
- Швы между сегментами визуально незаметны (stateful effects плавно переходят)
- Временные файлы удаляются при cancel и при ошибке
- `ffmpeg -f concat` не перекодирует видео (`-c:v copy`)

---

### Задача 3.2. Аудио анализировать порциями, а не весь сразу

**Файл:** `backend/src/render/analyzer.ts`, `backend/src/render/worker.ts`

Сейчас:
```typescript
// worker.ts:83-93 — весь PCM → весь AudioData[] сразу
const { pcm, sampleRate } = await decodeAudioFile(audioFilePath);
const frameDataList = analyzeAudio(pcm, sampleRate, fps, ...);
```

Проблема: для 5-минутного трека (decode: mono 48 kHz, f32le — см. `analyzer.ts:43-48`):
- PCM: 5 × 60 × 48000 × 4 bytes = **~55 MB** — остаётся в памяти, это неизбежно без streaming decode
- AudioData[]: 9000 кадров × (Float32Array frequencies + Float32Array waveform) → **сотни MB** — это и есть основная цель задачи

Решение: **ленивый анализ по сегментам**.

```typescript
// Не хранить весь frameDataList в памяти
// Для каждого сегмента анализировать только нужный диапазон

interface AudioAnalyzer {
  getFrameData(frameIndex: number): AudioData;
  dispose(): void;
}

function createStreamingAudioAnalyzer(
  pcm: Float32Array,
  sampleRate: number,
  fps: number,
  sensitivity: number,
  smoothing: number,
): AudioAnalyzer
```

Реализация: хранить PCM (это неизбежно), вычислять AudioData по запросу и кэшировать только окно текущего сегмента. После завершения сегмента — вычищать кэш.

**Критерии приёмки:**
- Пиковое потребление RAM по AudioData = размер одного сегмента × sizeof(AudioData)
- Поведение рендера не меняется (те же частоты, тот же результат)
- Совместно с этапами 2 и 3.1: пиковое RAM worker-процесса < 600 MB при 720p, 5 мин (PCM ~55 MB + сегментное окно AudioData + reorderBuffer с backpressure)

---

## ЭТАП 4: Preflight — жёсткое блокирование до очереди

**Цель этапа:** тяжёлые jobs не попадают в очередь вообще.  
**Файлы:** `shared/renderPreflight.ts`, `backend/src/render/preflightCapabilities.ts`, `backend/src/render/routes.ts`

---

### Задача 4.1. Добавить лимиты по длительности в preflight

**Файл:** `shared/renderPreflight.ts`

Добавить поля в `RenderPreflightCapabilities`:

```typescript
maxDurationSec: number;       // максимально допустимая длина
warnDurationSec: number;      // длина, при которой выдаётся предупреждение
```

Значения для всех tier'ов (дополнить все три объекта в `RENDER_PREFLIGHT_CAPABILITIES`):

```typescript
baseline: {
  ...
  maxDurationSec: 300,    // 5 минут — hard block
  warnDurationSec: 120,   // 2 минуты — предупреждение
},
standard: {
  ...
  maxDurationSec: 600,    // 10 минут
  warnDurationSec: 300,   // 5 минут
},
high: {
  ...
  maxDurationSec: 1800,   // 30 минут
  warnDurationSec: 600,   // 10 минут
},
```

Добавить в `RenderPreflightReason`:
```typescript
| 'durationWarning'   // длительность выше warnDurationSec, но ниже maxDurationSec
```

Добавить проверку в `evaluateServerRenderPreflight` (до проверки complexityScore):

```typescript
if (input.durationSec > capabilities.maxDurationSec) {
  return { level: 'blocked', reason: 'durationTooLong', complexityScore };
}
// warning по длительности накапливается, но не перекрывает уже найденный blocked
let durationWarning: RenderPreflightResult | null = null;
if (input.durationSec > capabilities.warnDurationSec) {
  durationWarning = { level: 'warning', reason: 'durationWarning', complexityScore };
}
// ...в конце, вместо return { level: 'ok' }:
if (durationWarning) return durationWarning;
return { level: 'ok', reason: null, complexityScore };
```

---

### Задача 4.2. Добавить preflight-проверку разрешения

**Файл:** `shared/renderPreflight.ts`

```typescript
maxWidth: number;
maxHeight: number;
```

Значения для всех tier'ов (дополнить все три объекта в `RENDER_PREFLIGHT_CAPABILITIES`):

```typescript
baseline: {
  maxWidth: 1280,
  maxHeight: 720,
},
standard: {
  maxWidth: 1920,
  maxHeight: 1080,
},
high: {
  maxWidth: 3840,
  maxHeight: 2160,
},
```

Добавить в `evaluateServerRenderPreflight`:

```typescript
if (input.width > capabilities.maxWidth || input.height > capabilities.maxHeight) {
  return { level: 'blocked', reason: 'resolutionTooHigh', complexityScore };
}
```

Синхронизировать с runtime config в `backend/src/render/preflightCapabilities.ts` — по аналогии с тем, как уже clamp'ится `maxRecommendedFps`:

```typescript
export function getRenderPreflightCapabilities(): RenderPreflightCapabilities {
  const base = RENDER_PREFLIGHT_CAPABILITIES[detectTier()];
  return {
    ...base,
    allow120Fps:        base.allow120Fps && config.maxRenderFps >= 120,
    maxRecommendedFps:  Math.min(base.maxRecommendedFps, config.maxRenderFps),
    allowUltraQuality:  base.allowUltraQuality && (process.env.ALLOW_ULTRA_QUALITY === 'true'),
    maxWidth:           Math.min(base.maxWidth,  config.maxRenderWidth),   // ← добавить
    maxHeight:          Math.min(base.maxHeight, config.maxRenderHeight),  // ← добавить
  };
}
```

Это гарантирует, что preflight и route-валидация из config всегда согласованы при env override.

---

### Задача 4.3. Расширить существующий preflight в routes.ts под новые проверки

**Файл:** `backend/src/render/routes.ts`

> **Контекст:** `routes.ts:456-471` уже вызывает `evaluateServerRenderPreflight` и возвращает HTTP 422 при `level === 'blocked'`. Реализация присутствует. Задача — расширение, а не новая реализация.

Что расширить:
- Новые причины блокировки (`ultraDisabled`, `durationTooLong`, `resolutionTooHigh`) автоматически обрабатываются существующим `if (preflight.level === 'blocked')` — отдельного кода для них не требуется
- Проверить, что `buildPreflightErrorMessage` в `routes.ts` покрывает новые `RenderPreflightReason` или выдаёт вменяемый fallback
- Добавить новые i18n-ключи для клиентского отображения

**Fail-closed для durationSec:** Сейчас `routes.ts:461` передаёт `durationSec ?? 0` в preflight — если `probeAudioDurationSeconds` вернул `null`, проверка по `maxDurationSec` молча отключается.

Изменить поведение на fail-closed:

```typescript
const durationSec = await probeAudioDurationSeconds(config.ffmpegPath, audioFilePath);
if (durationSec === null) {
  return reply.status(422).send({
    error: 'Cannot determine audio duration',
    errorCode: 'RENDER_AUDIO_DURATION_UNKNOWN',
  });
}
// дальше передавать durationSec без ?? 0
```

**Критерии приёмки:**
- 1080p проект не создаёт запись в DB, сразу получает 422 (уже работает — не регрессировать)
- Новые причины блокировки возвращают понятное сообщение в теле ответа
- 6-минутный трек на baseline tier не попадает в очередь после добавления `maxDurationSec`

---

## ЭТАП 5: UI и пользовательский опыт

**Цель этапа:** пользователь понимает ограничения до попытки рендера.  
**Файлы:** `frontend/src/components/ExportPanel.tsx`, `frontend/src/i18n/index.tsx`

---

### Задача 5.1. Расширить preflight в ExportPanel под новые причины блокировки

**Файл:** `frontend/src/components/ExportPanel.tsx`

> **Контекст:** `ExportPanel.tsx` уже импортирует `evaluateServerRenderPreflight` и `RENDER_PREFLIGHT_CAPABILITIES` и вычисляет `serverPreflight`. Задача — расширение существующей логики под новые `RenderPreflightReason`.

Что добавить:
- Убедиться, что `serverPreflight.reason` `'ultraDisabled'`, `'durationTooLong'`, `'resolutionTooHigh'` отображаются в UI (блокируют кнопку Export и показывают понятное сообщение)
- Не трогать Sidebar.tsx — preflight-логика экспорта там отсутствует

Поведение:
- Статус `ok` → кнопка активна
- Статус `warning` → кнопка активна, показывать предупреждение
- Статус `blocked` → кнопка неактивна, показывать причину на понятном языке (через i18n)

---

### Задача 5.2. Добавить i18n-ключи для новых причин блокировки

**Файл:** `frontend/src/i18n/index.tsx`

Добавить EN + RU переводы для новых `RenderPreflightReason`:
- `ultraDisabled`
- `durationTooLong`
- `durationWarning`
- `resolutionTooHigh`

---

## 4. Сводная таблица файлов и задач

| Файл | Затронут задачами |
|---|---|
| `backend/src/config.ts` | 1.1, 1.5, 3.1 |
| `backend/src/render/worker.ts` | 1.5, 2.1, 3.1, 3.2 |
| `backend/src/render/frameWorker.ts` | 2.1 |
| `backend/src/render/workerService.ts` | 1.3, 1.4 |
| `backend/src/render/routes.ts` | 4.3 (расширение) |
| `backend/src/render/preflightCapabilities.ts` | 1.2.4, 4.1, 4.2 |
| `shared/renderPreflight.ts` | 1.2.1–1.2.3, 4.1, 4.2 |
| `backend/src/render/analyzer.ts` | 3.2 |
| `frontend/src/components/ExportPanel.tsx` | 5.1 (расширение) |
| `frontend/src/i18n/index.tsx` | 5.2 |

---

## 5. Порядок реализации и приоритеты

```
СЕЙЧАС ПАДАЕТ → Этап 1 (1 день, минимум кода)
                  └─ 1.1 + 1.3 + 1.4 + 1.5 дают 80% стабильности

ЗАКРЫТЬ КОРЕНЬ → Этап 2 (1-2 дня)
                  └─ backpressure навсегда убирает OOM от reorderBuffer

ДОЛГОСРОЧНО    → Этап 3 (3-5 дней)
                  └─ сегментный рендер + ленивый аудиоанализ = RAM-bounded при любой длине

PREVЁНЦИЯ      → Этап 4 + 5 (1-2 дня)
                  └─ тяжёлые jobs режутся до очереди + UI informing
```

---

## 6. Что не делать

- **Не увеличивать retry** в надежде, что OOM пройдёт — не пройдёт, это детерминированная ошибка.
- **Не повышать параллелизм** (больше воркеров) в надежде ускориться — только хуже RAM.
- **Не оставлять 1080p/4K/ultra** как обычные опции на этом сервере — они математически не помещаются.
- **Не делать сегменты по 2 секунды** — слишком много ffmpeg-процессов, лучше 20-30 сек.
- **Не кодировать аудио в каждый сегмент** — только в финальный concat.
- **Не использовать `ffmpeg -f concat` с `-c:v libx264`** при склейке — это перекодирует видео заново. Нужен строго `-c:v copy`.

---

## 7. Переменные окружения после всех изменений

```dotenv
# Серверный рендер — конфигурация для слабого VPS (8 GB / 4 CPU)

# Лимиты разрешения и FPS
MAX_RENDER_WIDTH=1280
MAX_RENDER_HEIGHT=720
MAX_RENDER_FPS=30
MAX_RENDER_VIDEO_BITRATE=6000000

# Параллелизм
RENDER_WORKER_CONCURRENCY=1     # одновременных jobs на весь сервер
RENDER_FRAME_WORKERS=1          # render threads внутри одного job

# Backpressure
MAX_INFLIGHT_FRAMES=60          # потолок reorderBuffer (~210 MB при 720p)

# Сегментный рендер
RENDER_SEGMENT_DURATION_SEC=30  # длина одного сегмента
RENDER_SEGMENT_WARMUP_SEC=2     # warmup перед каждым сегментом

# Качество
ALLOW_ULTRA_QUALITY=false       # ultra требует отдельного render-node

# Preflight tier (автодетект если не задан)
RENDER_PREFLIGHT_TIER=baseline

# Retry
MAX_RENDER_RETRIES=1            # только одна повторная попытка для временных ошибок
```

---

## 8. Критерии приёмки всего ТЗ

- [ ] Рендер 720p30, 4 мин, stateful effect не вызывает OOM
- [ ] Пиковое RAM worker-процесса < 800 MB при любой длине трека до 5 мин  
  *(AudioData[] всего трека пока в памяти — задача 3.2 не реализована)*
- [ ] API (`GET /api/render`) отвечает < 200 ms во время активного рендера
- [x] Попытка запустить 1080p → HTTP 422 без создания job
- [x] Два одновременных запроса → второй в очереди, не параллельно
- [x] OOM не приводит к retry
- [ ] Финальное видео: аудио синхронизировано, нет видимых швов между сегментами
- [x] Временные файлы сегментов удаляются при cancel и при успехе
