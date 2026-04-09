# Тотальный разбор: segmented render, resume, audio-analysis cache и реальная перспектива 4K

**Дата:** 2026-04-09  
**Актуальность:** по исходникам в репозитории на текущий момент, а не по старым заметкам  
**Контекст:** серверный рендер видео в `backend/src/render/*`

---

## 1. Короткий ответ

### 1.1. Можно ли сделать рендер по 2-3 секунды, чтобы после падения продолжать с последнего куска?

Да. Более того, проект уже **частично** к этому готов:

- сегментация видео уже реализована в `backend/src/render/worker.ts`
- каждый сегмент уже рендерится в отдельный `seg_XXX.mp4`
- финал уже собирается через `ffmpeg concat + audio mux`

Но **resume сейчас нет**, потому что:

- сегменты пишутся во временную директорию `os.tmpdir()/render_<jobId>`
- при ошибке эта директория удаляется
- в БД нет checkpoint-полей по сегментам
- worker при рестарте просто ставит job обратно в `queued` и запускает его заново

### 1.2. Поможет ли это для 4K?

Да, но только **частично**.

`2-3s` сегменты + resume:

- уменьшают повторную работу после падения
- упрощают восстановление
- делают pipeline более управляемым

Но они **не решают автоматически** главные тяжёлые места:

- весь PCM сейчас держится целиком в памяти
- весь `AudioData[]` для всего трека строится целиком в памяти
- stateful pre-simulation идёт по всему треку
- 4K `ultra` даёт очень тяжёлый raw-frame budget сам по себе

Итог:

- для `4K high` без `ultra` это имеет смысл
- для `4K ultra` на слабом узле это плохая ставка даже с resume
- для реальной стабильности 4K нужен не только segmented render, но и segmented audio-analysis cache

---

## 2. Что реально происходит в коде сейчас

### 2.1. Общий pipeline job

Текущий путь job:

`routes.ts -> workerService.ts -> childProcess.ts -> childRunner.ts -> worker.ts`

Ключевые точки:

- `backend/src/render/routes.ts` принимает job, валидирует settings и кладёт запись в `render_jobs`
- `backend/src/render/workerService.ts` поднимает следующий `queued` job
- `backend/src/render/childProcess.ts` форкает отдельный child process на каждый render
- `backend/src/render/worker.ts` выполняет весь pipeline рендера

Это уже хороший фундамент:

- падение job не убивает основной worker service
- можно строить resume поверх уже существующей сегментации

### 2.2. Сегментация видео уже есть

Факты по коду:

- `backend/src/config.ts:33`  
  `renderSegmentDurationSec` по умолчанию равен `30`
- `backend/src/render/worker.ts:82`  
  `buildSegments(...)` режет весь трек на сегменты
- `backend/src/render/worker.ts:98`  
  каждый сегмент получает свой путь `seg_XXX.mp4`
- `backend/src/render/worker.ts:244`  
  `renderSegmentToFile(...)` кодирует один сегмент в отдельный MP4 без аудио
- `backend/src/render/worker.ts:373`  
  `concatSegmentsWithAudio(...)` склеивает готовые сегменты и подмешивает аудио
- `backend/src/render/worker.ts:503`  
  временная директория сегментов: `os.tmpdir()/render_<jobId>`

То есть идея "делить на куски и потом собирать" у вас уже не гипотеза, а текущая архитектура.

### 2.3. Почему resume сейчас не работает

Ключевые места:

- `backend/src/render/worker.ts:606-608`  
  после успешного завершения `tmpDir` удаляется
- `backend/src/render/worker.ts:620-621`  
  при ошибке `tmpDir` тоже удаляется
- `backend/src/render/workerService.ts:246-274`  
  после рестарта worker все `processing` job просто переводятся обратно в `queued`
- `backend/src/db/schema.ts:32-48`  
  в `render_jobs` нет полей вроде `lastCompletedSegment`, `segmentCount`, `manifestPath`, `analysisStatePath`

Следствие:

- даже если `seg_000.mp4 ... seg_042.mp4` уже были готовы, после падения они уничтожаются
- при следующем запуске job начинается заново с нуля

### 2.4. Ограничение по памяти кадрами уже частично решено

Раньше главным убийцей памяти был бесконтрольный `reorderBuffer`. Сейчас в коде уже есть backpressure:

- `backend/src/render/worker.ts:435`  
  `MAX_INFLIGHT_FRAMES`
- `backend/src/render/frameWorker.ts:49-59`  
  каждый worker ждёт token перед рендером следующего кадра
- `backend/src/render/worker.ts:457-459`  
  token возвращается после записи кадра в `ffmpeg`

Это означает:

- число "сырых" кадров в полёте ограничено
- память по кадрам больше не растёт бесконечно вместе с длиной трека

Но это **не** убирает другие большие куски памяти:

- PCM целиком
- `AudioData[]` целиком
- canvas/raw buffers для 4K

### 2.5. Аудио сейчас анализируется целиком на весь трек

Факты:

- `backend/src/render/analyzer.ts:39-84`  
  `decodeAudioFile(...)` декодирует весь аудиофайл в один `Float32Array`
- `backend/src/render/analyzer.ts:11-34`  
  `analyzeAudio(...)` строит `AudioData[]` сразу для всех кадров
- `backend/src/render/worker.ts:465-477`  
  decode и analyze происходят до начала основного segmented render

Следствие:

- сегментация видео уже есть
- сегментации аудиоанализа пока нет
- после падения job пересчитывает аудиоанализ заново

### 2.6. Preflight/policy сейчас мягче, чем может показаться по документам

По коду:

- `backend/src/render/routes.ts:477-486`  
  preflight вычисляется, но прямо рядом стоит комментарий: `Preflight is advisory only in current policy mode`
- `backend/src/render/preflightCapabilities.ts:17`  
  `blockComplexityScore` принудительно выставлен в `Number.MAX_SAFE_INTEGER`
- `backend/src/render/preflightCapabilities.ts:9-26`  
  capabilities собираются не из реального baseline-tier, а на базе `RENDER_PREFLIGHT_CAPABILITIES.high` с последующим ограничением

Практический смысл:

- если поднять policy/env caps до 4K, preflight сам по себе не станет достаточно жёсткой защитой
- для тяжёлого 4K это означает, что устойчивость надо обеспечивать архитектурой pipeline, а не надеждой на preflight

### 2.7. Есть расхождение между кодом и частью существующей документации

Например:

- `docs/RENDER_PIPELINE.md` описывает preflight как hard-block до постановки job в очередь
- фактический код в `backend/src/render/routes.ts:477-486` делает preflight advisory

Для решений ниже ориентиром считаются **исходники**, а не старые doc-формулировки.

---

## 3. Что такое audio analysis в этом проекте

### 3.1. Это не аудиофайл, а набор чисел по каждому кадру

Формат описан в `shared/audioData.ts`.

В каждом `AudioData` лежат:

- `frequencies: Float32Array`
- `waveform: Float32Array`
- набор scalar-полей: `bass`, `mid`, `treble`, `energy`, `energySmoothed`, `isBeat`, `bpm`, `pitchHz`, `spectralFlux`, `novelty` и другие

### 3.2. Реальный размер одного кадра анализа

По коду:

- `shared/audioAnalysis.ts:3-4`  
  `FFT_SIZE = 2048`, `BINS = 1024`
- `shared/audioAnalysis.ts:224`  
  `frequencies` имеет длину `1024`
- `shared/audioAnalysis.ts:316`  
  `waveform` тоже имеет длину `1024`

Минимальная оценка сырого бинарного размера на кадр:

- `frequencies`: `1024 * 4 = 4096 bytes`
- `waveform`: `1024 * 4 = 4096 bytes`
- scalar-поля: примерно `150-200 bytes`

Итого:

- около `8.2-8.4 KB` на кадр в бинарном представлении
- около `250 KB/s` при `30 fps`
- около `15 MB/min` анализа на диске

Ориентиры:

- `2 min @ 30 fps` -> примерно `30 MB`
- `5 min @ 30 fps` -> примерно `75 MB`
- `10 min @ 30 fps` -> примерно `150 MB`

Это вполне подъёмно для NVMe. Для JSON такой объём был бы заметно хуже по размеру, parse cost и GC.

### 3.3. Почему нельзя бездумно хранить только часть полей

В проекте эффекты реально используют много разных частей `AudioData`:

- `frequencies` используются, например, в `SpectrumBars`, `CircularSpectrum`, `TunnelRibbons`, `NeonGridEffect`
- `waveform` используется, например, в `Waveform`, `FireEffect`, `HypnoVortex`
- `energy`, `isBeat`, `bass`, `treble`, `pitchHz`, `spectralFlux`, `novelty` и другие используются в разных эффектах

См.:

- `shared/effects/*.ts`
- `shared/renderUtils.ts:97-147`

Дополнительно:

- `shared/renderUtils.ts:97-117`  
  `scaleAudioData(...)` создаёт новые версии `frequencies` и `waveform`
- `shared/renderUtils.ts:125-147`  
  `smoothAudioData(...)` интерполирует `frequencies`, `waveform` и ряд scalar-полей

Следствие:

- "лёгкий кэш только с bass/mid/treble" с текущим контрактом не совместим
- если не менять контракт эффектов, кэш должен хранить **полный** `AudioData`

---

## 4. Можно ли резать audio analysis на куски

Да. Это не только возможно, но и является правильным следующим шагом после сегментации видео.

Но важно разделять два сценария.

### 4.1. Плохой сценарий: независимый анализ каждого куска с нуля

Это даст швы на границах, потому что анализатор stateful.

Состояние хранится в `shared/audioAnalysis.ts:17-37`:

- `smoothedMag`
- `prevSmoothedMag`
- `energyHistory`
- `lastBeatTime`
- `beatTimes`
- `estimatedBpm`
- `lastBeatStrength`
- `energySmoothed`
- `prevEnergySmoothed`
- `waveformGain`
- `transientWindow`
- и др.

Если каждый кусок анализировать с пустым `AnalyzerState`, на стыках начнут отличаться:

- сглаживание спектра
- beat detection
- tempo stability
- transient rate
- waveform normalization

### 4.2. Правильный сценарий: последовательный segmented analysis с checkpoint state

Правильная модель:

1. аудио анализируется **последовательно**, сегмент за сегментом
2. после каждого сегмента сохраняется:
   - бинарный файл `analysis/seg_XXX.bin`
   - checkpoint состояния анализатора на границе сегмента
3. при возобновлении job следующий сегмент анализируется не с нуля, а из последнего checkpoint

Это сохраняет непрерывность анализа и убирает повторную работу.

### 4.3. Какие поля `AnalyzerState` реально надо сохранять

Нужно сохранять состояние, влияющее на следующий кадр:

- `smoothedMag`
- `prevSmoothedMag`
- `energyHistory`
- `historyIndex`
- `lastBeatTime`
- `beatTimes`
- `estimatedBpm`
- `lastBeatStrength`
- `energySmoothed`
- `prevEnergySmoothed`
- `isFirstFrame`
- `frameIndex`
- `waveformGain`
- `transientWindow`
- `transientIndex`
- `transientCount`
- `transientWindowSize`

Не нужно сохранять scratch-буферы:

- `re`
- `im`

Дополнительное упрощение:

- `beatTimes` в расчётах реально используется только как `slice(-8)`  
  см. `shared/audioAnalysis.ts:380-410`

Значит checkpoint можно хранить компактнее, чем полный исходный объект.

---

## 5. Что даст segmented audio-analysis cache на практике

### 5.1. Что именно улучшится

- job после падения не будет пересчитывать уже готовый анализ
- memory footprint станет ближе к "текущий сегмент", а не "весь трек"
- retry станет заметно дешевле
- длинные рендеры станут более предсказуемыми

### 5.2. Что это не решит

- это не удешевит сам drawing 4K-кадров
- это не уменьшит CPU на `libx264`
- это не сделает `4K ultra` автоматически безопасным

То есть:

- segmented analysis cache решает прежде всего `RAM + retry/restart cost`
- сам 4K bottleneck остаётся ещё и в raw RGBA pipeline

---

## 6. Почему `2-3s` сегменты помогают, но не магически

### 6.1. Плюсы коротких сегментов

- точнее checkpoint
- меньше потеря работы при падении
- меньше объём "живых" промежуточных файлов/данных в одном куске
- проще делать retry на уровне сегмента

### 6.2. Минусы слишком коротких сегментов

- больше запусков `ffmpeg`
- длиннее concat list
- выше orchestration overhead
- чаще warmup/reset на stateful effects

Для ориентира:

- `5 min` ролик при сегменте `30s` -> `10` сегментов
- `5 min` ролик при сегменте `3s` -> `100` сегментов
- `5 min` ролик при сегменте `2s` -> `150` сегментов

Вывод:

- `2-3s` имеет смысл именно как **resume mode**
- это не лучший универсальный default для всех export-ов

Практичный компромисс:

- обычный режим: `10-30s`
- 4K/resume mode: `2-5s`

---

## 7. Реальная перспектива 4K на текущем узле

### 7.1. Что происходит с кадром 4K

Оценка raw RGBA кадра:

- `3840 * 2160 * 4 = 31,622,400 bytes` -> около `30.2 MiB`

В `ultra`:

- `backend/src/render/worker.ts:484-487`  
  `ssScale = 2`
- значит реальный render canvas становится `7680x4320`
- размер raw RGBA кадра уже `126,489,600 bytes` -> около `120.6 MiB`

### 7.2. Что это значит для `MAX_INFLIGHT_FRAMES`

Если оставить `MAX_INFLIGHT_FRAMES=60`:

- `4K high` -> до примерно `1.8 GiB` только на in-flight raw frames
- `4K ultra` -> до примерно `7.2 GiB` только на in-flight raw frames

И это ещё **без**:

- canvas/native buffer overhead
- ffmpeg процесса
- PCM
- `AudioData[]`
- других аллокаций в Node и `@napi-rs/canvas`

### 7.3. Практический вывод по 4K

На текущем сервере:

- `4K high` можно пытаться делать только в очень зажатом режиме
- `4K ultra` на этом узле не выглядит разумной целевой конфигурацией

Если всё-таки нужен `4K high` на слабом узле, минимальный runtime-профиль такой:

- `RENDER_WORKER_CONCURRENCY=1`
- `RENDER_FRAME_WORKERS=1`
- `MAX_INFLIGHT_FRAMES=1..2`
- `RENDER_SEGMENT_DURATION_SEC=2..5`
- persistent resume
- segmented audio-analysis cache
- без `ultra`

Даже в этом режиме рендер будет медленным. Но он станет хотя бы архитектурно достижимым.

---

## 8. Рекомендуемая целевая архитектура

### 8.1. Рабочая директория job должна быть постоянной, а не временной

Вместо `os.tmpdir()/render_<jobId>`:

`data/outputs/<jobId>/work/`

Предлагаемая структура:

```text
data/outputs/<jobId>/
  input.mp3
  output.mp4
  thumb.jpg
  work/
    manifest.json
    segments/
      seg_000.mp4
      seg_001.mp4
      ...
    analysis/
      seg_000.bin
      seg_001.bin
      ...
    checkpoints/
      seg_000.json        ← analyzerState + effectStates + warmupEffectStates
      seg_001.json
      ...
```

Смысл:

- при ошибке данные не исчезают
- worker может подняться и продолжить
- cleanup делается только после `done` или явной отмены/TTL

### 8.2. Нужен manifest job

Минимальный `manifest.json`:

```json
{
  "schemaVersion": 1,
  "jobId": "abc",
  "audioHash": "sha256:...",
  "settingsHash": "sha256:...",
  "fps": 30,
  "width": 3840,
  "height": 2160,
  "quality": "high",
  "segmentDurationSec": 3,
  "framesPerSegment": 90,
  "segmentCount": 100,
  "completedAnalysisSegments": [0, 1, 2],
  "completedRenderSegments": [0, 1],
  "finalMuxDone": false
}
```

Это уже даёт resume даже без миграции БД.

### 8.3. Resume по сегментам можно сделать в два уровня

#### Вариант A. Минимальный MVP без миграции БД

Логика:

- worker при старте job смотрит `work/manifest.json`
- если manifest подходит по `audioHash + settingsHash`, job продолжает работу
- готовые `seg_XXX.mp4` не рендерятся повторно
- готовые `analysis/seg_XXX.bin` не пересчитываются повторно

Плюсы:

- минимум изменений
- быстрое внедрение

Минусы:

- UI не знает детально, до какого сегмента дошёл job

#### Вариант B. Полный вариант с миграцией БД

Добавить в `render_jobs`, например:

- `segment_count`
- `last_completed_segment`
- `analysis_completed_segment`
- `manifest_path`
- `work_dir`

Плюсы:

- прозрачный прогресс
- проще диагностика
- UI может показывать "resume from segment 42/100"

Минусы:

- нужна миграция и расширение API

### 8.4. Кэш audio analysis должен быть бинарным

Не JSON.

Причины:

- сильно компактнее
- быстрее писать/читать
- меньше нагрузки на GC
- легко читать по сегментам

### 8.5. Самый практичный формат кэша

Оптимальный для текущего проекта вариант:

- один бинарный файл на сегмент
- внутри него подряд лежат `FrameRecord` фиксированной длины

Например:

```text
analysis/seg_000.bin
  header
  frame_000
  frame_001
  ...
```

Где `frame_N` содержит:

- `frequencies[1024]`
- `waveform[1024]`
- все scalar-поля `AudioData`

Плюсы:

- не нужно "объединять анализ" в один общий файл
- сегмент читается целиком и сразу идёт в рендер текущего куска
- формат хорошо совпадает с текущей моделью segmented render

### 8.6. Checkpoint состояния анализатора и эффектов

#### Аудио-анализатор

На конец каждого сегмента:

- сохранить `AnalyzerState` без scratch-полей `re/im`
- сохранять только последние 8 beat times

На старте следующего сегмента:

- загрузить checkpoint
- продолжить `analyzeFrameFromSamples(...)` с правильным состоянием

Это даёт continuity без швов между сегментами.

#### Stateful effects (огонь, дым, частицы)

Эта проблема **уже решена** — механизм существует в `backend/src/render/frameWorker.ts`.

При параллельном рендере каждый chunk получает:

```typescript
type ChunkMsg = {
  warmupFrames: AudioData[];           // кадры для прогрева, не попадают в ffmpeg
  frames: AudioData[];                 // реальные кадры сегмента
  initialEffectStates?: Record<string, EffectState>;      // JS-состояние на старте сегмента
  warmupStartEffectStates?: Record<string, EffectState>;  // JS-состояние на старте warmup окна
};
```

Порядок применения (`frameWorker.ts`):

1. `applyEffectStates(warmupStartEffectStates)` — восстановить JS-состояние (позиции частиц, trail-история)
2. Прогнать warmup frames — canvas trail нарастает по правильной траектории
3. `applyEffectStates(initialEffectStates)` — safety net против float-drift
4. Рендерить реальные кадры сегмента

Для resume это значит: нужно только **сохранить `initialEffectStates` и `warmupStartEffectStates` в checkpoint-файл** на границе каждого сегмента. Никакой новой архитектуры не требуется — инфраструктура `setState`/`getState` на эффектах уже есть.

Итоговый формат одного checkpoint-файла (`checkpoints/seg_NNN.json`):

```json
{
  "analyzerState": { ... },
  "effectStates": { ... },
  "warmupEffectStates": { ... }
}
```

Единственный нюанс: если эффект использует `Math.random()` без seed, warmup может дать слегка другие позиции частиц в canvas trail. Это не проблема для resume: сегмент N ещё не был отрендерен, зрителю не с чем сравнивать. JS-состояние (позиции частиц) восстанавливается точно через `initialEffectStates`, визуального шва не будет.

### 8.7. В конце не нужно "объединять анализ"

Объединять нужно только видео.

`AudioData`:

- это промежуточный cache/checkpoint
- он нужен для resume и текущего сегмента
- после финального `output.mp4` его можно удалить по TTL или сразу

То есть правильная модель:

- анализ не является финальным артефактом
- анализ является техническим кешем пайплайна

---

## 9. Поэтапный план внедрения

### Этап 1. Persistent segment resume

Сделать сначала:

- перенос temp-workspace из `os.tmpdir()` в `outputs/<jobId>/work`
- не удалять сегменты при обычной ошибке
- при старте job сканировать готовые `seg_XXX.mp4`
- пропускать готовые render-сегменты

Это уже даст большой практический выигрыш для длинных рендеров.

### Этап 2. Manifest + analysis cache без миграции БД

Добавить:

- `manifest.json`
- `analysis/seg_XXX.bin`
- `checkpoints/seg_XXX.json` (analyzerState + effectStates + warmupEffectStates)

При возобновлении:

- не пересчитывать анализ готовых сегментов
- продолжать анализ и рендер с последнего checkpoint

### Этап 3. Ограничить режим 4K

Для слабого render-node:

- не давать `ultra`
- принудительно `RENDER_FRAME_WORKERS=1`
- `MAX_INFLIGHT_FRAMES=1..2`
- отдельный policy-profile для "4K slow resume mode"

### Этап 4. Опционально: миграция БД и улучшение UI

Добавить в БД состояние сегментов и прогресс.

Это нужно не для базовой работоспособности, а для:

- наблюдаемости
- диагностики
- точного прогресса в UI

### Этап 5. Следующий большой шаг: streaming/segment decode PCM

Сейчас весь PCM по-прежнему грузится целиком:

- `backend/src/render/analyzer.ts:39-84`

Даже после segmented analysis cache это останется следующей крупной зоной роста.

Если когда-нибудь потребуется действительно комфортный `4K` и длинные треки:

- нужно будет переводить и decode на потоковый или segment-based режим

---

## 10. Что я бы рекомендовал делать в этом проекте

### 10.1. Минимум, который имеет высокий ROI

Сделать:

1. persistent work dir
2. segment resume
3. binary audio-analysis cache per segment
4. analyzer checkpoint per segment

Это даст основной выигрыш без полной переделки render engine.

### 10.2. Чего не делать первым шагом

Не стоит начинать с:

- полной смены effect contract
- попытки "оптимизировать всё в один огромный формат"
- попытки сделать `4K ultra` на слабом узле
- aggressive multi-thread tuning

Это не даст лучшего соотношения "риск / эффект".

### 10.3. Самая прагматичная цель

Реалистичная цель для текущего железа:

- стабильный `720p/1080p`
- экспериментальный `4K high` в медленном resume-режиме
- `4K ultra` оставить только для более сильного отдельного render-node

---

## 11. Итоговый вывод

Да, `audio analysis` можно хранить в файле. Это просто набор чисел по кадрам, а не "ещё один аудиофайл".

Да, его можно и нужно резать на сегменты.

Да, segmented analysis вместе с segmented render даст реальный смысл:

- меньше RAM
- дешевле retry
- resume после падения
- меньше повторной работы

Но правильная модель не такая:

- "нарезали всё по 2 секунды и в конце склеили анализ"

А такая:

- анализ идёт последовательно по сегментам
- каждый сегмент кэшируется на диск
- состояние анализатора сохраняется на границе сегментов
- рендер читает только нужный сегмент
- объединяется только итоговое видео

Итог по 4K:

- `2-3s + resume` полезно и стоит делать
- само по себе этого недостаточно
- реальный путь к стабильному `4K high` на слабом сервере:  
  `persistent segment resume + audio-analysis cache + строгий low-memory runtime`
- `4K ultra` на текущем узле не выглядит разумной целевой конфигурацией
