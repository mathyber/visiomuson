?# Спектр как базовый слой визуализации

Дата анализа: 2026-04-25.

> **✅ Реализовано (актуализация 2026-08-29).** Центральное предложение этого документа — вынести
> спектр из `effect` в отдельный тип слоя — воплощено: генератор `'spectrum'` существует наравне с
> `'effect'`/`'shape'`/`'text'`/`'image'`/`'subtitles'`/`'3d'`, хранится в `layer.modules[0].type`
> (читается через `resolveGeneratorType()`, а не через `layerType` — этого поля на `Layer` больше
> нет вообще, не только для спектра, см. `CLAUDE.md` → "Module-chain migration"). Спектральные
> renderer-ы вынесены в собственный `frontend/src/visualizer/shared/spectrum/registry.ts`
> (`SPECTRUM_REGISTRY`, 11 записей), отдельно от `EFFECT_REGISTRY`. `octaveBands` — единственный
> сигнал для пользовательских спектральных стилей, `useOctaveBands`-переключателя в UI нет;
> `frequencies` остался в `AudioData` только для низкоуровневых/диагностических эффектов, как и
> предлагалось. Конкретные детали ниже (названия стилей, структура файлов, план шагов) во многом
> устарели как план работ — актуальное состояние см. `docs/CURRENT_FUNCTIONALITY.md` §3.3/§4.1 и
> `docs/EFFECTS_GUIDE.md` ("Что называется эффектом, спектром и пресетом"). Документ оставлен как
> есть — он объясняет мотивацию решения, которая по-прежнему верна.

## Вводная

В проекте сейчас нет реальных пользователей, поэтому обратная совместимость сохранённых проектов не является ограничением. Это сильно меняет оптимальное решение: вместо мягкой миграции через старый `layerType: 'effect'` лучше сразу привести модель к правильному виду.

Короткий вывод: спектр нужно вынести из "эффектов" в отдельный тип слоя `spectrum`, а пользовательский выбор неоктавных полос убрать полностью. Для обычного спектра должен использоваться только `octaveBands`. Низкоуровневый `frequencies` нужно оставить в `AudioData` для внутренних, технических и специальных эффектов, но не как пользовательский режим базового спектра.

## Что есть сейчас

Сейчас редактор работает с типами слоёв:

- `effect`
- `image`
- `text`
- `shape`

Это задано во фронтенд-фабрике:

- `frontend/src/layers/layerFactories.ts`

Слой `effect` по умолчанию создаётся как спектр:

```ts
{
  layerType: 'effect',
  effect: 'spectrum',
  palette: 'neon'
}
```

То есть спектр фактически является базовым музыкальным слоем, но в модели проекта он спрятан внутри общей категории эффектов.

Спектральные визуализации сейчас реализованы как эффекты:

- `spectrum` -> `shared/effects/SpectrumBars.ts`
- `circular` -> `shared/effects/CircularSpectrum.ts`
- `pulsehalo` -> `shared/effects/PulseHaloEffect.ts`
- частично `heartpulse` -> `shared/effects/HeartPulseEffect.ts`

Регистрация эффектов находится в:

- `shared/effects/registry.ts`

## Где находится спектральный сигнал

Аудио-анализ уже отдаёт спектр как общую часть `AudioData`:

- `frequencies`: сырой FFT-массив по bin-ам;
- `octaveBands`: 30 полос 1/3 октавы от 20 Hz до 20 kHz.

Файлы:

- `shared/audioData.ts`
- `shared/audioAnalysis.ts`

Это важное наблюдение: спектр уже поднят на уровень аудио-данных. Не поднят только слойный и пользовательский уровень.

Общие операции тоже уже умеют работать со спектром:

- `scaleAudioData(...)`
- `smoothAudioData(...)`
- `applySpectrumFloorCut(...)`

Файл:

- `shared/renderUtils.ts`

Значит, выделение `spectrum` в отдельный тип слоя не требует переизобретать аудио-анализ. Нужно в основном разделить модель слоя, UI и рендер-ветвление.

## Почему спектр не должен быть обычным эффектом

### Спектр является базовой сущностью редактора

Для музыкального визуализатора спектр ближе к "тексту", "картинке" и "фигуре", чем к декоративным эффектам. Это не просто один из визуальных пресетов, а основной способ показать частотную структуру музыки.

Текущая продуктовая модель:

- добавить эффект;
- внутри эффектов выбрать спектр.

Более правильная модель:

- добавить спектр;
- выбрать стиль спектра: столбцы, круг, halo и т.д.

### Эффекты и спектральные стили имеют разную природу

Обычный эффект отвечает на вопрос: "какую абстрактную аудио-реактивную графику добавить?"

Спектральный слой отвечает на другой вопрос: "как показать частотное распределение музыки?"

Смешивание этих сущностей приводит к размытию UI:

- в одном списке оказываются базовый спектр, круговой спектр, дым, огонь, vortex, диагностика;
- общие настройки спектра дублируются в разных эффектах;
- пользователю труднее понять, где базовая визуализация, а где декоративная надстройка.

### Без требований совместимости нет причины сохранять старую схему

Если бы уже были реальные пользователи и сохранённые проекты, разумно было бы сначала сделать UI-категорию "Спектр" поверх старого `layerType: 'effect'`. Но сейчас это лишний промежуточный слой.

Лучше сразу сделать чистую модель:

```ts
layerType: 'spectrum'
spectrumStyle: 'bars' | 'circular' | 'halo'
spectrumParams: Record<string, unknown>
```

## Нужно ли отказаться от неоктавных полос

Да. В пользовательском спектре нужно отказаться от выбора `useOctaveBands`.

Это не значит удалить `frequencies` из `AudioData`. Нужно удалить именно пользовательскую возможность выбирать "октавные / неоктавные полосы" для базовых спектральных визуализаций.

### Почему `octaveBands` должны быть единственным режимом для spectrum layer

`octaveBands` лучше соответствуют музыкальному восприятию:

- низкие частоты получают достаточно визуального пространства;
- верхние частоты не забивают картинку огромным количеством FFT-bin-ов;
- столбцы, радиальные формы и halo выглядят музыкальнее и стабильнее;
- результат меньше зависит от FFT size и sample rate;
- поведение проще объяснять: это музыкальные частотные полосы.

`frequencies` полезны, но это технический сигнал:

- он нужен для низкоуровневых FFT-эффектов;
- он нужен для диагностики;
- он может пригодиться для специальных эффектов с нестандартной геометрией;
- он не должен быть обычным переключателем в базовом спектре.

### Что делать с `useOctaveBands`

Так как совместимость не важна:

- удалить `useOctaveBands` из `SpectrumBars`;
- удалить `useOctaveBands` из `CircularSpectrum`;
- удалить этот параметр из схем эффектов;
- не поддерживать старое значение `useOctaveBands: false`;
- всегда читать `data.octaveBands` в спектральных стилях.

Если где-то нужен сырой FFT-эффект, это должен быть отдельный эффект или dev/admin-инструмент, а не режим базового спектра.

## Целевая модель слоя

Добавить новый тип слоя:

```ts
export interface SpectrumLayer {
  id: string;
  layerType: 'spectrum';
  spectrumStyle: 'bars' | 'circular' | 'halo';
  palette?: string;
  customPalette?: string[];
  spectrumParams?: Record<string, unknown>;
  opacity: number;
  blendMode: string;
  transform?: Transform;
  postFx?: {
    blurPx?: number;
    brightness?: number;
  };
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
  layerSensitivity?: number;
  layerSmoothing?: number;
  startTime?: number | null;
  endTime?: number | null;
}
```

Название поля `spectrumStyle` лучше, чем `effect`, потому что стиль спектра не является обычным эффектом. Он выбирает способ отрисовки одного и того же базового слоя.

## Предлагаемая структура стилей спектра

Сейчас можно начать с трёх стилей:

- `bars`: вертикальные столбцы, бывший `spectrum`;
- `circular`: круговой спектр, бывший `circular`;
- `halo`: спектральное halo, если хочется вынести `pulsehalo` из обычных эффектов.

Не обязательно сразу переносить `heartpulse` в spectrum layer. Это гибридный эффект: там сердце является главным объектом, а спектр только вторичной графикой. Его можно оставить обычным эффектом.

## Общие настройки spectrum layer

Общие настройки должны жить на уровне спектрального слоя, а не дублироваться в каждом стиле:

- `spectrumPower`: контраст/кривая амплитуды;
- `spectrumFloorCut`: подрезка тихого спектрального фона;
- `spectrumMirror`: зеркальность, если стиль поддерживает;
- `spectrumDetail` или style-specific `barDensity`;
- `palette` / `customPalette`;
- transform;
- crop;
- post-fx;
- per-layer sensitivity/smoothing.

Style-specific параметры можно оставить внутри `spectrumParams`:

```ts
spectrumParams: {
  barDensity?: number;
  cornerRadius?: number;
  rotate?: boolean;
  diskSize?: number;
  glowStrength?: number;
}
```

Важно не тащить в общий слой параметры, которые относятся только к одному стилю.

## Что оставить в обычных эффектах

В `effect` должны остаться декоративные и абстрактные аудио-реактивные визуалы:

- `waveform`, если считать его отдельным аудио-слоем, либо позже вынести в `waveform`;
- `neongrid`;
- `hypnovortex`;
- `colorsmoke`;
- `fire`;
- `tunnelribbons`;
- `aurorabloom`;
- `neonorbital`;
- `beatgradientmirror`;
- `heartpulse`;
- диагностика и dev/admin эффекты.

Отдельный вопрос: `waveform` тоже является базовой аудио-визуализацией, как и спектр. Если делать модель последовательно, позже можно вынести и его:

```ts
layerType: 'waveform'
```

Но сейчас вопрос про спектр, и его стоит вынести первым.

## Какие файлы нужно изменить

### Типы слоя

Изменить:

- `frontend/src/api/client.ts`
- возможно `shared/renderUtils.ts`, если там появятся общие типы для spectrum layer.

Добавить `layerType: 'spectrum'` в union.

### Фабрика слоёв

Изменить:

- `frontend/src/layers/layerFactories.ts`

Добавить:

```ts
export type LayerKind = 'effect' | 'spectrum' | 'image' | 'text' | 'shape';
```

И фабрику:

```ts
if (type === 'spectrum') {
  return {
    ...base,
    layerType: 'spectrum',
    spectrumStyle: 'bars',
    palette: 'neon',
    blendMode: 'source-over',
    spectrumParams: {
      spectrumPower: 2.2,
      spectrumFloorCut: 0.6,
    },
  };
}
```

### UI слоёв

Изменить:

- `frontend/src/components/LayersSidebar.tsx`
- `frontend/src/components/EffectPickerModal.tsx`
- `frontend/src/i18n/index.tsx`

Сделать:

- отдельную кнопку "Добавить спектр";
- отдельную панель настроек спектра;
- отдельный выбор `spectrumStyle`;
- убрать `useOctaveBands` из UI;
- не показывать базовые спектральные стили в обычном списке эффектов.

### Рендеринг

Нужно добавить ветку `layer.layerType === 'spectrum'` во все render contexts:

- `frontend/src/visualizer/VisualizerEngine.ts`
- `frontend/src/visualizer/VisualizerWorker.ts`
- `frontend/src/offline/OfflineRenderWorker.ts`

Сейчас эффект-ветка делает:

```ts
const effectParams = { ...getEffectDefaults(effectName), ...layer.effectParams };
const tunedData = typeof effectParams.spectrumFloorCut === 'number'
  ? applySpectrumFloorCut(layerData, effectParams.spectrumFloorCut)
  : layerData;
EFFECTS[effectName]?.draw(ctx, tunedData, width, height, palette, effectParams);
```

Для spectrum layer должно быть что-то вроде:

```ts
const spectrumParams = {
  ...getSpectrumStyleDefaults(layer.spectrumStyle),
  ...layer.spectrumParams,
};
const tunedData = typeof spectrumParams.spectrumFloorCut === 'number'
  ? applySpectrumFloorCut(layerData, spectrumParams.spectrumFloorCut)
  : layerData;
SPECTRUM_RENDERERS[layer.spectrumStyle].draw(ctx, tunedData, width, height, palette, spectrumParams);
```


Изменить:


Там входящие слои реконструируются вручную. Нужно добавить отдельную ветку:

```ts
if (l.layerType === 'spectrum') {
  return {
    ...base,
    layerType: 'spectrum',
    spectrumStyle: normalizeSpectrumStyle(l.spectrumStyle),
    palette: String(l.palette ?? 'neon'),
    customPalette: ...,
    spectrumParams: ...
  };
}
```

Так как обратная совместимость не нужна, можно не поддерживать автоматическое преобразование старых `effect: 'spectrum'` в `layerType: 'spectrum'`.

### Registry

Лучше завести отдельный registry для спектральных renderer-ов:

- `shared/spectrum/registry.ts`
- `shared/spectrum/SpectrumBars.ts`
- `shared/spectrum/CircularSpectrum.ts`
- `shared/spectrum/PulseHaloSpectrum.ts`, если halo переносится.

Это чище, чем оставлять spectrum renderer-ы в `shared/effects`.

Минимальный вариант:

- оставить классы временно в `shared/effects`;
- но экспортировать их через `SPECTRUM_REGISTRY`;
- удалить их из обычного `EFFECT_REGISTRY`.

Более чистый вариант:

- физически перенести файлы в `shared/spectrum`;
- переименовать классы так, чтобы они не назывались effect-ами.

С учётом отсутствия пользователей лучше выбрать более чистый вариант.

## Предлагаемый порядок работ

### Шаг 1. Удалить пользовательский режим неоктавных полос

Изменить:

- `shared/effects/SpectrumBars.ts`
- `shared/effects/CircularSpectrum.ts`

Сделать:

- всегда использовать `data.octaveBands`;
- удалить `useOctaveBands` из params schema;
- убрать внутреннюю ветку `params.useOctaveBands`;
- оставить `frequencies` в `AudioData`.

### Шаг 2. Создать `shared/spectrum`

Добавить:

- `shared/spectrum/BaseSpectrumRenderer.ts`
- `shared/spectrum/SpectrumBars.ts`
- `shared/spectrum/CircularSpectrum.ts`
- `shared/spectrum/registry.ts`

Цель: отделить базовые спектральные renderer-ы от обычных эффектов.

### Шаг 3. Добавить `layerType: 'spectrum'`

Изменить типы:

- `frontend/src/api/client.ts`

Добавить поля:

- `spectrumStyle`;
- `spectrumParams`;
- `palette`;
- `customPalette`.

### Шаг 4. Обновить фабрики и UI

Изменить:

- `frontend/src/layers/layerFactories.ts`
- `frontend/src/components/LayersSidebar.tsx`
- `frontend/src/i18n/index.tsx`

Сделать:

- кнопку добавления spectrum layer;
- preview/name/icon для spectrum layer;
- настройки spectrum style;
- общие настройки спектра;
- убрать spectrum/circular из обычного effect picker.

### Шаг 5. Обновить все render contexts

Изменить:

- `frontend/src/visualizer/VisualizerEngine.ts`
- `frontend/src/visualizer/VisualizerWorker.ts`
- `frontend/src/offline/OfflineRenderWorker.ts`

Добавить единый helper, чтобы не копировать логику:

```ts
renderSpectrumLayer(ctx, layer, audioData, width, height)
```



Изменить:


Добавить sanitization для `spectrum` и удалить ожидание, что спектр является `effect`.

### Шаг 7. Обновить документацию и тесты

Изменить:

- `docs/CURRENT_FUNCTIONALITY.md`
- `docs/EFFECTS_GUIDE.md`
- `docs/ONBOARDING.md`
- `tests/audioAnalysis.test.ts`, если тесты затрагивают поведение `octaveBands`.

Добавить smoke-проверки:

- создание spectrum layer;
- live render spectrum layer;
- отсутствие `useOctaveBands` в UI params.

## Что можно удалить без сожаления

Так как реальных пользователей нет, можно удалить:

- поддержку `effectParams.useOctaveBands`;
- UI-переключатель `useOctaveBands`;
- старую идею, что `effect: 'spectrum'` является дефолтным effect layer;
- отображение `spectrum` и `circular` как обычных эффектов;
- legacy-комментарии про optional frequencies в user-facing спектре.

Не нужно удалять:

- `AudioData.frequencies`;
- расчёт FFT;
- эффекты, которым реально нужен сырой FFT;
- диагностику.

## Итоговая рекомендация

С учётом отсутствия реальных пользователей лучше не делать промежуточную совместимую миграцию. Правильное решение:

1. Ввести настоящий `layerType: 'spectrum'`.
2. Вынести спектральные renderer-ы из обычного `EFFECT_REGISTRY` в отдельный `SPECTRUM_REGISTRY`.
3. Использовать только `octaveBands` для пользовательских спектральных слоёв.
4. Полностью убрать `useOctaveBands` из пользовательской модели.
5. Оставить `frequencies` только как низкоуровневое поле для специальных эффектов и диагностики.

Так модель станет проще: спектр будет базовым слоем, эффекты останутся эффектами, а UI перестанет предлагать технический выбор, который обычному пользователю не нужен.
