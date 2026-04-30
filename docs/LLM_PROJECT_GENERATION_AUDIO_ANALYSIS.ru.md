# LLM Project Generation через анализ трека

Дата: 2026-04-30
Статус: продуктово-технический разбор, без реализации

## 1. Идея фичи

Пользователь загружает трек, система анализирует музыку и отдает LLM структурированное описание: темп, сетку битов, секции, энергию, настроение, ключевые события и ограничения редактора. LLM на основе этих данных собирает проект визуализации: создает слои, выбирает эффекты, палитры, таймлайны, параметры реактивности и переходы.

Важно: LLM не должна напрямую "угадывать музыку" из сырого аудио. Ее задача - работать как режиссер/аранжировщик поверх уже рассчитанного `track_analysis.json` и каталога возможностей Visiomuson.

## 2. Что именно нужно получить из аудио

Для генерации проекта полезны не все аудио-признаки подряд, а те, которые можно надежно превратить в визуальные решения.

### Базовый слой данных

| Данные | Зачем LLM | Пример применения |
|---|---|---|
| `duration` | ограничить таймлайн | не создавать слои за пределами трека |
| `bpm` | синхронизация циклов | pulse/rotation/zoom по долям |
| `beats[]` | точные акценты | вспышки, удары, смена масштаба |
| `downbeats[]` | начало такта | крупные переходы каждые 4/8/16 тактов |
| `sections[]` | структура песни | intro, verse, chorus, bridge, drop, outro |
| `energy_curve[]` | динамика | усиление плотности эффектов к припеву/drop |
| `novelty/events[]` | заметные изменения | смена сцены, палитры, композиции |
| `loudness/crest` | степень агрессии | резкие vs мягкие визуальные реакции |
| `spectral_profile` | тембр | теплые/темные/яркие палитры |
| `key/mode` | тональность | цветовая гармония, настроение |
| `mood/genre/tags` | арт-дирекшн | cyberpunk для aggressive/electronic, soft grain для ambient |
| `confidence` | уровень доверия | если анализ слабый, LLM выбирает безопасные пресеты |

### Расширенный слой данных

Не входит в первую версию, потому что принято решение обойтись без stems и не отправлять аудио во внешние analysis API.

| Данные | Зачем | Когда нужно |
|---|---|---|
| `stems` vocals/drums/bass/other | разные эффекты реагируют на разные источники | премиум-качество, клипы, сложные проекты |
| `vocal_segments` | показать вокальные моменты | lyric/video mood sync |
| `instrument_activity` | понимать, где барабаны/бас/вокал активны | автосборка многослойных сцен |
| `note_events/MIDI` | мелодические эффекты | piano/lead-reactive визуалы |
| `embeddings` | общая семантика трека | похожие пресеты, стиль, авто-классификация |

## 3. Главный вывод по технологиям

Уточненное ограничение продукта: наружу можно отправлять только текстовый запрос к LLM. Сам аудиофайл, фрагменты аудио, stems и сырые аудиоданные не отправляются во внешние API. Платной внешней зависимостью может быть только LLM, вероятно Grok или аналогичная модель.

Рекомендуемый стек не должен начинаться с дорогого универсального audio AI API. Для этой фичи лучше собрать локальный анализатор и внешний LLM-planner:

1. `All-In-One Music Structure Analyzer` как основной источник BPM, beats, downbeats и секций.
2. `librosa` как основной локальный источник energy/spectral/onset/novelty/loudness/tonal/chroma.
3. Опционально `Essentia`, только после юридической проверки лицензии.
4. Без stems в MVP и без обязательного deep-analysis режима.
5. LLM получает только нормализованный `track_analysis.json`, каталог эффектов и строгую схему проекта.

Практический вывод: `Cyanite`, `Music.ai`, облачный stem separation и другие audio API не входят в рекомендуемый MVP, потому что нарушают ограничение "не отправлять аудио наружу". Mood/genre можно либо приблизительно вывести локально из аудиодескрипторов, либо дать LLM право выбрать стиль из user intent и музыкальной структуры без внешнего tagging.

## 3.1 Зафиксированные продуктовые решения

- Внешний платный API: только LLM.
- Аудиофайл анализируется локально/на своем backend.
- Stems не делаем в первой версии.
- Кнопка генерации находится в `/new` и показывается только если текущий источник проекта - загруженный аудиофайл.
- Генерация заменяет содержимое текущего проекта: слои, таймлайн, визуальные настройки и параметры эффектов.
- Аудиофайл остается тем же; генератор не должен удалять или заменять audio source.
- Перед заменой проекта нужен явный confirm, если внутри проекта уже есть слои или несохраненные изменения.
- Нужно предусмотреть дневной лимит использования фичи на пользователя.
- Для guest/anonymous режима фича либо недоступна, либо имеет отдельный очень низкий лимит, чтобы не платить за LLM без контроля.

## 4. Сравнение технологий

### 4.1 All-In-One Music Structure Analyzer

Источник: https://github.com/mir-aidj/all-in-one

Что дает:

- BPM.
- Beats.
- Downbeats.
- Позицию доли внутри такта.
- Границы секций.
- Метки секций: intro, verse, chorus, bridge, outro и похожие.
- Frame-level activations и embeddings при расширенном режиме.

Плюсы:

- Почти идеально совпадает с задачей автогенерации визуального проекта.
- Выдает именно музыкальную структуру, а не только спектральные числа.
- JSON-результат легко превратить в контекст для LLM.
- Есть CLI и Python API.

Минусы:

- Python/PyTorch-зависимости.
- Для Windows может быть сложнее из-за NATTEN/madmom-зависимостей.
- Секции не всегда будут музыкально безошибочны, нужен confidence/fallback.

Оценка для фичи: основной кандидат для `structure_analysis`.

### 4.2 librosa

Источник: https://librosa.org/doc/latest/index.html

Что дает:

- Onset envelope.
- Beat tracking.
- Tempo estimate.
- Chroma/tonal descriptors.
- Spectral centroid, rolloff, flatness, contrast, MFCC.
- RMS energy.

Плюсы:

- Зрелая Python-библиотека для MIR.
- Хорошо подходит для расчетов, которые нужно контролировать самим.
- Удобна как baseline/fallback.
- Лицензия дружелюбнее для коммерческого продукта, чем AGPL-стек.

Минусы:

- Beat/downbeat/section качество хуже специализированных нейросетевых моделей.
- Mood/genre сама по себе не дает.
- Нужно самим проектировать агрегации и confidence.

Оценка для фичи: обязательный инженерный инструмент для низкоуровневых признаков и fallback.

### 4.3 Essentia

Источник: https://essentia.upf.edu/documentation.html

Что дает:

- Большой набор DSP/MIR-дескрипторов.
- High-level music descriptors.
- TensorFlow-модели и классификаторы при подключении соответствующих моделей.
- Python, C++ и JavaScript bindings.

Плюсы:

- Очень сильная библиотека для музыкального анализа.
- Подходит для построения собственного серьезного анализатора.
- Может заменить часть `librosa` и tagging pipeline.

Минусы:

- AGPLv3 по умолчанию. Для закрытого коммерческого сервиса это юридический риск, если нет proprietary license.
- Сложнее в эксплуатации, чем `librosa`.
- Для MVP может быть избыточна.

Оценка для фичи: технически сильный вариант, но лицензию нужно проверить до интеграции в продукт.

### 4.4 madmom

Источник: https://madmom.readthedocs.io/en/v0.16/modules/features/downbeats.html

Что дает:

- RNN beat/downbeat activations.
- DBN/HMM downbeat tracking.
- Сильная классическая MIR-база для ритма.

Плюсы:

- Хороша для beat/downbeat tracking.
- На ней или рядом с ней построены многие исследовательские пайплайны.

Минусы:

- Старый Python-стек, возможны проблемы с актуальными версиями Python/NumPy.
- Не решает mood/genre/sections целиком.
- В production лучше использовать как зависимость через готовый контейнер, а не пытаться глубоко встраивать.

Оценка для фичи: полезна косвенно, но не лучший прямой MVP-интерфейс. Если брать `allin1`, отдельно начинать с `madmom` не нужно.

### 4.5 Cyanite API

Источник: https://api-docs.cyanite.ai/docs/audio-analysis-v6-classifier/

Статус для текущего решения: не использовать в MVP, потому что это внешний audio API. Раздел оставлен как ориентир, какие semantic labels теоретически полезны, если в будущем политика отправки аудио наружу изменится.

Что дает:

- BPM.
- Key.
- Mood scores: aggressive, calm, dark, energetic, happy, sad, uplifting и т.д.
- Genre/style/instrument-like classifiers в рамках API.

Плюсы:

- Быстрый способ получить mood/genre/key без собственного ML.
- Хороший вход для LLM-режиссуры.
- Возвращает scores, а не только один ярлык.

Минусы:

- Внешний API, стоимость, privacy, зависимость от вендора.
- Не заменяет точные beats/downbeats/sections.
- Нужно внимательно проверить права на отправку пользовательских треков третьей стороне.

Оценка для фичи: не подходит под текущий privacy/cost constraint. Можно вернуться позже, если появится отдельное согласие пользователя на отправку аудио в сторонний analysis API.

### 4.6 Music.ai

Источник: https://music.ai/docs/api/reference

Статус для текущего решения: не использовать в MVP, потому что это внешний audio-processing workflow. Наружу должен уходить только текстовый payload для LLM.

Что дает:

- Workflow-based аудиообработку через API.
- Upload/job/status модель.
- Потенциально можно собрать workflow под stem separation, tagging, transcription и другие задачи.

Плюсы:

- Быстрее интегрировать сложные ML-пайплайны без своей GPU-инфраструктуры.
- Удобная job-модель похожа на render jobs.

Минусы:

- Нужно отдельно проверить доступные workflow, цены и права.
- Риск vendor lock-in.
- Для core-фичи лучше не завязывать всю генерацию на один закрытый workflow.

Оценка для фичи: не подходит под текущий MVP. Может быть полезен только для отдельного enterprise/opt-in режима.

### 4.7 Demucs

Источник: https://github.com/facebookresearch/demucs

Что дает:

- Source separation: drums, bass, vocals, other.
- В v4 используется Hybrid Transformer Demucs.

Плюсы:

- Один из лучших open-source вариантов для stems.
- Stems сильно повышают качество аудиореактивной визуализации.
- Можно анализировать энергию отдельно по drums/bass/vocals.

Минусы:

- Тяжелый GPU/CPU пайплайн.
- Репозиторий Meta помечен как неактивно поддерживаемый; есть форки, но это надо учитывать.
- Для каждого трека это дорого по времени и ресурсам.

Оценка для фичи: не включать в первую версию. Даже self-hosted Demucs не нужен, пока принято решение обойтись без stems.

### 4.8 Spleeter

Источник: https://github.com/deezer/spleeter

Что дает:

- 2 stems: vocals/accompaniment.
- 4 stems: vocals/drums/bass/other.
- 5 stems: vocals/drums/bass/piano/other.

Плюсы:

- Простая интеграция.
- Быстрее и легче, чем Demucs.
- MIT license.

Минусы:

- Качество обычно ниже Demucs.
- TensorFlow-стек устаревший.
- Последний релиз старый, production-риск выше.

Оценка для фичи: fallback для дешевого stem-analysis, но не стратегический выбор.

### 4.9 Basic Pitch

Источник: https://github.com/spotify/basic-pitch

Что дает:

- Audio-to-MIDI.
- Note events.
- Pitch bends.
- Работает с разными инструментами, но лучше на одном инструменте за раз.

Плюсы:

- Хорошо для мелодических визуальных эффектов.
- Может дать "ноты" для pitch-reactive сцен.
- Есть Python и TypeScript варианты.

Минусы:

- Для полного микса результат может быть шумным.
- Не нужен для первого автогенератора проекта.
- Лучше работает после stem separation или на соло-инструментах.

Оценка для фичи: расширение для будущего, не MVP.

### 4.10 MERT / music embeddings

Источник: https://huggingface.co/papers/2306.00107

Что дает:

- Self-supervised music audio embeddings.
- Обобщенные признаки для downstream-задач: tagging, similarity, classification.

Плюсы:

- Перспективно для подбора пресетов по похожести треков.
- Можно построить внутренний recommender: "этому треку подходят такие визуальные шаблоны".

Минусы:

- Не дает напрямую beat grid и секции.
- Нужен свой классификатор/индекс поверх embeddings.
- Это research/ML-инфраструктура, не быстрая продуктовая фича.

Оценка для фичи: полезно на позднем этапе, когда появится датасет успешных проектов.

## 5. Рекомендуемая архитектура данных

### 5.1 Нормализованный `track_analysis.json`

LLM должна получать не сырые файлы разных библиотек, а один стабильный контракт.

```json
{
  "version": 1,
  "durationSec": 187.4,
  "global": {
    "bpm": 124.0,
    "bpmConfidence": 0.87,
    "key": "F minor",
    "keyConfidence": 0.72,
    "moods": {
      "energetic": 0.91,
      "dark": 0.64,
      "uplifting": 0.22
    },
    "genres": {
      "electronic": 0.83,
      "drum_and_bass": 0.58
    }
  },
  "timeline": {
    "beats": [0.42, 0.90, 1.38],
    "downbeats": [0.42, 2.34, 4.26],
    "sections": [
      { "start": 0.0, "end": 16.0, "label": "intro", "confidence": 0.76 },
      { "start": 16.0, "end": 48.0, "label": "verse", "confidence": 0.68 },
      { "start": 48.0, "end": 80.0, "label": "chorus", "confidence": 0.81 }
    ],
    "events": [
      { "time": 48.0, "type": "section_change", "strength": 0.92 },
      { "time": 63.5, "type": "impact", "strength": 0.86 }
    ]
  },
  "curves": {
    "resolutionSec": 0.5,
    "energy": [0.12, 0.14, 0.19],
    "brightness": [0.33, 0.35, 0.41],
    "novelty": [0.02, 0.03, 0.31]
  },
  "stems": {
    "available": false,
    "activity": {}
  },
  "quality": {
    "overallConfidence": 0.78,
    "warnings": []
  }
}
```

Это не финальная схема, а ориентир. Главное - разделить `global`, `timeline`, `curves`, `stems`, `quality`.

### 5.2 Что давать LLM кроме анализа

LLM нужна не только музыка, но и описание редактора:

- Список доступных `layerType`: effect, image, text, shape.
- Список эффектов и короткое описание, когда они уместны.
- Допустимые параметры каждого эффекта.
- Палитры и правила выбора цвета.
- Ограничения производительности: максимальное число слоев, сложность, длительность.
- Схема проекта, которую LLM обязана вернуть.
- Примеры хороших проектов как few-shot контекст.

Без этого LLM будет генерировать красивые, но несовместимые с редактором идеи.

## 6. Рекомендуемый пайплайн MVP

### Этап 1. Audio Analysis Job

При загрузке трека создается async job:

1. Decode audio через ffmpeg.
2. Привести к WAV/mono или stereo по требованиям анализаторов.
3. Запустить `allin1` для BPM/beats/downbeats/sections.
4. Запустить `librosa` для energy/spectral/novelty curves.
5. Локально посчитать приближенные semantic hints: `brightness`, `aggressiveness`, `density`, `dynamic_range`, `tonalness`, `calmness` из дескрипторов.
6. Сложить нормализованный `track_analysis.json` рядом с проектом.

Никакой audio payload не отправляется наружу. Во внешний LLM API уходит только компактный текстовый/JSON-контекст: результат анализа, каталог эффектов, ограничения проекта и user intent.

### Этап 2. Project Planning Prompt

LLM получает:

- `track_analysis.json`.
- `effects_catalog.json`.
- `project_schema.json`.
- product constraints.
- user intent, если есть: "сделай cyberpunk", "минималистично", "для shorts", "агрессивно".
- current project metadata: audio source id, duration, canvas settings, но без бинарного аудио.

LLM возвращает не текстовое описание, а JSON-план проекта.

### Этап 3. Deterministic Validator

Перед сохранением проекта нужен валидатор:

- Проверить схему.
- Удалить неизвестные эффекты/поля.
- Ограничить количество слоев.
- Зажать числовые параметры в диапазоны.
- Проверить `startTime/endTime`.
- Проверить, что ссылка на текущий audio source существует.
- Рассчитать complexity score.
- Применить проект как replace operation: удалить старые слои/таймлайн-настройки, сохранить текущий аудиофайл и базовые project identity поля.

LLM нельзя доверять как последнему источнику truth.

### Этап 4. Preview + Regenerate

Пользователь видит созданный проект и может нажать:

- Regenerate full project.
- Make calmer / more intense.
- More beat-synced.
- More cinematic.
- Use fewer layers.

## 7. Production-пайплайн

### Базовый режим

Запускается для всех треков:

- `allin1`: structure.
- `librosa`: curves.
- local semantic hints из аудиодескрипторов.
- LLM project generation.

Ожидаемый UX: пользователь ждет десятки секунд, не минуты.

### Deep Analysis режим

Не входит в первую версию. Если позже вернуться к идее deep analysis, он должен быть отдельным opt-in режимом, а не частью кнопки генерации в `/new`.

- Возможный self-hosted Demucs без отправки аудио наружу.
- Отдельные curves по drums/bass/vocals/other.
- Basic Pitch для melodic stem, если есть смысл.
- Более точная генерация сцен: drums управляют вспышками, bass управляет масштабом, vocals управляют текстом/ореолом.

Ожидаемый UX: async job, прогресс, можно закрыть страницу и вернуться позже.

## 8. Как LLM должна принимать режиссерские решения

### Пример правил

- Если `section.label = intro`, делать меньше слоев, ниже opacity, медленные движения.
- Если начинается `chorus/drop`, добавлять новый ведущий эффект или менять палитру.
- Если `energy` растет 8+ тактов подряд, планировать build-up: увеличение scale, density, brightness.
- Если `downbeat`, использовать крупные изменения; если обычный beat, только короткий pulse.
- Если `mood.dark > 0.7`, избегать радужных happy-палитр.
- Если `bpm > 150`, не делать слишком много независимых быстрых анимаций, иначе будет визуальный шум.
- Если `overallConfidence < 0.6`, выбирать простую beat-reactive композицию без сложной структуры.

### Почему это лучше, чем "пусть LLM сама придумает"

LLM хорошо выбирает композиционные решения, но плохо гарантирует точную синхронизацию с аудио. Точные таймкоды должны приходить из анализаторов, а LLM должна решать, какие визуальные действия повесить на эти таймкоды.

## 9. Промпт-контракт для LLM

Нужен строгий контракт:

- Вернуть только JSON.
- Использовать только эффекты из каталога.
- Не создавать несуществующие поля.
- Все времена в секундах.
- Не более N слоев.
- Не более M активных слоев одновременно.
- Каждый слой должен иметь понятную роль: background, rhythm, accent, texture, text, transition.
- Если confidence низкий, использовать conservative mode.

Пример системной инструкции для генератора:

```text
You are a visual project planner. Use the supplied track analysis and effect catalog.
Return a valid project JSON only. Do not invent unavailable effects or parameters.
Synchronize major visual changes to section starts and downbeats. Use beats for short accents.
Keep the project renderable under the supplied complexity budget.
```

## 10. UX фичи

### Размещение в `/new`

Кнопка `Сгенерировать проект` находится в `/new`. Она показывается только при выполнении условий:

- текущий источник проекта - загруженный аудиофайл;
- аудио успешно декодируется и имеет известную длительность;
- пользователь авторизован, если лимиты привязаны к account id;
- пользователь не превысил дневной лимит;
- сейчас не идет другая генерация или render job, которая конфликтует с заменой проекта.

Если текущий источник - микрофон, system audio/display audio или пустой проект, кнопку не показывать или показывать disabled-состояние с пояснением: \"Доступно после загрузки аудиофайла\".

### Поведение кнопки

Нажатие запускает pipeline:

1. Проверить дневной лимит.
2. Если в проекте уже есть слои/ручные настройки, показать confirm: генерация заменит текущий проект внутри `/new`, аудиофайл сохранится.
3. Запустить локальный audio analysis job.
4. Отправить в LLM только `track_analysis.json`, каталог эффектов, schema и style intent.
5. Провалидировать JSON-проект.
6. Заменить текущие слои и визуальные настройки на сгенерированные.
7. Увеличить счетчик usage только после успешного LLM-запроса или после успешной генерации - это нужно решить отдельно.

Рекомендация по биллингу лимита: считать usage после успешного ответа LLM, даже если validator потом внес repair. Если LLM API упал до ответа, лимит не списывать.

### Первый вариант интерфейса

После загрузки трека показывать блок:

- "Analyze track and generate project".
- Статусы: decoding, structure analysis, local audio hints, generating project, validating.
- Переключатель style intent: Auto, Minimal, Energetic, Cinematic, Glitch, Ambient.
- Текст лимита: "Осталось N генераций сегодня".
- Disabled state при превышении лимита: "Дневной лимит генераций исчерпан".

### Что показать после генерации

- Краткое объяснение: "Нашли 124 BPM, 7 секций, высокий energy на 0:48 и 1:36".
- Кнопки быстрых правок.
- Timeline markers: sections/events.
- Возможность сохранить как обычный проект и дальше редактировать руками.

### Replace-семантика

Генерация проекта в `/new` - это не merge, а replace:

- удалить текущие generated/manual layers;
- сбросить timeline layer layout к сгенерированному состоянию;
- заменить background/canvas/effect settings, если они входят в ответ LLM;
- сохранить audio source, project id/session id, owner, upload metadata;
- сохранить auth/storage/quota state;
- не удалять загруженный файл из media storage.

Причина: merge старого и нового проекта делает результат непредсказуемым и усложняет валидатор. Если позже нужен merge-режим, его стоит делать отдельной командой типа \"добавить AI-слои поверх текущего\".

## 10.1 Дневные лимиты

Нужен серверный лимит, потому что расход денег возникает на LLM-запросе.

Минимальная модель:

- Таблица или поле usage с ключом `(userId, feature, date)`.
- `feature = ai_project_generation`.
- `date` считать в UTC, чтобы не было обхода через timezone.
- Для каждого запроса проверять `used < dailyLimit`.
- Инкремент делать транзакционно после успешного LLM response.
- Для admin можно иметь отдельный лимит или bypass.

Рекомендуемые лимиты на старт:

| Тип пользователя | Лимит |
|---|---:|
| Guest | 0 |
| Regular/free | 3 в день |
| Premium | 20 в день |
| Admin/tester | bypass или высокий лимит |

API должен возвращать понятную ошибку:

```json
{
  "errorCode": "AI_GENERATION_DAILY_LIMIT_EXCEEDED",
  "message": "Daily AI project generation limit exceeded",
  "limit": 3,
  "used": 3,
  "resetAt": "2026-05-01T00:00:00.000Z"
}
```

На frontend это отображается как disabled-кнопка и короткий текст рядом с ней. Не надо запускать audio analysis, если лимит уже исчерпан.

## 11. Риски

### Технические

- Beat/downbeat иногда ошибаются в треках с rubato, live drums, intro без ударных.
- Section detection может неправильно назвать chorus/verse.
- Mood/genre API может быть нестабильным или дорогим.
- Stem separation тяжелая и не должна блокировать базовый UX.
- LLM может сгенерировать слишком тяжелый проект без валидатора.

### Продуктовые

- Если генерация будет "средней", пользователь быстро потеряет доверие.
- Нужны стили/пресеты, иначе LLM будет делать однотипные визуалы.
- Пользователь должен иметь быстрые ручки управления результатом, а не только regenerate.

### Юридические и privacy

- Отправка пользовательского трека во внешний API требует явного раскрытия в policy/terms.
- Для copyrighted audio нельзя сохранять или использовать stems вне нужд пользователя без ясного правового основания.
- Essentia AGPLv3 требует отдельной юридической проверки перед коммерческим использованием в закрытом сервисе.

## 12. Оценка вариантов MVP

| Вариант | Состав | Плюсы | Минусы | Вердикт |
|---|---|---|---|---|
| Minimal local | librosa only + LLM | дешево, просто | слабая структура, нет mood | только прототип |
| Structure-first | allin1 + librosa + LLM | хорошая синхронизация, без stems, аудио не уходит наружу | semantic mood приблизительный | рекомендуемый MVP |
| Structure + local hints | allin1 + librosa + локальные эвристики + LLM | хороший баланс приватности и режиссуры | нужно настроить эвристики | рекомендуемый practical MVP |
| Structure + external tags | allin1 + librosa + Cyanite + LLM | богаче mood/genre | отправка аудио во внешний API | не подходит под текущее решение |
| Deep self-hosted | allin1 + librosa + Demucs + LLM | лучшее качество реактивности | дорого/долго, stems вне scope | не первая версия |
| Vendor workflow | Music.ai/другой API + LLM | быстро запустить | lock-in, цена, privacy | не подходит под текущее решение |

## 13. Рекомендуемый план внедрения

### Шаг 1. Спецификация данных

- Зафиксировать `track_analysis.json`.
- Зафиксировать `effects_catalog.json` для LLM.
- Зафиксировать JSON-схему проекта, которую можно валидировать автоматически.

### Шаг 2. Offline prototype

- На 20-30 разных треках прогнать `allin1` + `librosa`.
- Руками проверить качество beats/sections/events.
- Сохранить golden examples: track -> analysis -> generated project.

### Шаг 3. LLM planner без UI

- Сделать prompt/evaluator концептуально, пока без интеграции.
- Проверить, что LLM стабильно возвращает валидный проект.
- Добавить deterministic repair/validation слой.

### Шаг 4. Product MVP

- Async analysis job.
- Кнопка `Сгенерировать проект` в `/new`, видимая только для audio file source.
- Replace текущего проекта внутри `/new` с сохранением аудиофайла.
- Дневной usage limit на пользователя.
- Сохранение результата как обычного проекта после генерации.
- Regenerate с 3-5 style intents.

### Шаг 5. Улучшения после MVP

- Улучшить локальные semantic hints.
- Добавить историю генераций/undo, если replace окажется слишком жестким.
- Добавить быстрые команды правок: calmer, more energetic, fewer layers, stronger beat sync.
- Вернуться к self-hosted deep analysis только если базовая генерация доказала ценность.

## 14. Итоговая рекомендация

Для текущей концепции оптимальный фундамент: `allin1` для музыкальной структуры, `librosa` для управляемых аудиокривых, локальные semantic hints вместо внешнего audio tagging и строгий LLM-planner поверх нормализованного JSON.

Наружу отправляется только текстовый/JSON-контекст для LLM. Demucs, Basic Pitch, Cyanite и Music.ai не входят в первую версию. Самая важная инженерная часть - контракт между локальным анализом трека, каталогом возможностей редактора, дневными лимитами и валидируемым проектом, который LLM обязана вернуть.

## 15. Источники

- All-In-One Music Structure Analyzer: https://github.com/mir-aidj/all-in-one
- librosa documentation: https://librosa.org/doc/latest/index.html
- Essentia documentation: https://essentia.upf.edu/documentation.html
- madmom downbeat tracking documentation: https://madmom.readthedocs.io/en/v0.16/modules/features/downbeats.html
- Cyanite Audio Analysis V6 classifier docs: https://api-docs.cyanite.ai/docs/audio-analysis-v6-classifier/
- Music.ai API reference: https://music.ai/docs/api/reference
- Demucs GitHub repository: https://github.com/facebookresearch/demucs
- Spleeter GitHub repository: https://github.com/deezer/spleeter
- Basic Pitch GitHub repository: https://github.com/spotify/basic-pitch
- MERT paper page: https://huggingface.co/papers/2306.00107
