# Композитные визуальные пресеты как спектры/эффекты

## Задача

Сейчас можно сделать новый "вид спектра" на базе `StudioSpectrum`: зафиксировать часть параметров, скрыть часть контролов и показать результат в модалке как самостоятельный spectrum style.

Следующий уровень - сделать похожий механизм, но не для одного renderer-а, а для композиции из нескольких визуальных слоев: спектров, эффектов, возможно фигур, текста или изображений. В UI такая композиция должна выглядеть как один выбираемый "спектр" или "эффект", хотя внутри она рендерит несколько элементов поверх друг друга.

Пример желаемого результата:

- пользователь выбирает один пункт "Neon Reactor";
- внутри рисуются `StudioOrbit`, `PulseHalo`, мягкая waveform-линия и затемняющий glow;
- в слоях проекта это выглядит как один слой;
- админ может собрать такой пресет из текущей сцены и получить текст для registry.

## Главная развилка

Есть два принципиально разных продукта:

1. **Пресет проекта / сцены**
   - добавляет сразу несколько обычных слоев в проект;
   - пользователь потом видит и редактирует каждый слой отдельно;
   - проще реализовать, но это не "один эффект" в модалке.

2. **Композитный renderer**
   - выбирается как один spectrum/effect;
   - внутри сам рисует несколько child-renderer-ов;
   - сложнее, но соответствует запросу "выдавать как спектр/эффект".

Для текущей идеи нужен второй вариант, но первый полезен как промежуточный шаг или fallback.

## Рекомендованная модель

Добавить новый уровень registry: **visual preset / composite definition**.

Он не должен заменять `SPECTRUM_REGISTRY` и `EFFECT_REGISTRY`, а должен компилироваться в один из них через адаптер:

- если композиция воспринимается как способ показать частоты, она экспортируется как `spectrum`;
- если композиция воспринимается как самостоятельный образ/сцена, она экспортируется как `effect`.

Критерий:

- `spectrum`: без частотной геометрии композиция теряет смысл;
- `effect`: спектр может участвовать внутри, но главный объект - сцена, символ, движение, атмосфера.

## Предлагаемые сущности

### CompositeVisualDefinition

Концептуально:

```ts
type CompositeVisualDefinition = {
  kind: 'spectrum' | 'effect';
  label: L10n;
  icon: string;
  audioBias: Bias;
  usesSpectrum?: true;
  children: CompositeChild[];
  exposedParams?: ParamSchema;
  defaultParams?: Record<string, unknown>;
  hiddenParams?: string[];
};
```

### CompositeChild

Child - это не project layer один-в-один, а рендерная инструкция:

```ts
type CompositeChild = {
  id: string;
  type: 'spectrum' | 'effect' | 'shape' | 'text' | 'image';
  renderer: string;
  paletteMode?: 'parent' | 'fixed' | 'shifted';
  palette?: string[];
  opacity?: number;
  blendMode?: GlobalCompositeOperation;
  transform?: EffectTransform;
  crop?: CropSettings;
  postFx?: LayerPostFx;
  spectrumCommon?: SpectrumCommonSettings;
  params?: Record<string, unknown>;
  audio?: {
    sensitivity?: number;
    smoothing?: number;
    source?: 'parent' | 'preprocessed' | 'raw';
  };
  visibleWhen?: ParamVisibilityRule;
};
```

Почему это не обычный `Layer`:

- `Layer` содержит пользовательские поля проекта, timeline, image upload refs, UI-state;
- composite child должен быть компактным, стабильным и безопасным для registry;
- child не должен случайно тащить `id`, `startTime`, `endTime`, crop/image data и другие проектные детали без явного решения.

## Как это рендерить

Нужен `CompositeRenderer`, который принимает:

- canvas context;
- `AudioData`;
- размеры;
- palette;
- params composite-пресета;
- список children.

Он по очереди:

1. готовит audio data для child;
2. применяет child transform/crop/postFx;
3. выбирает palette;
4. вызывает нужный spectrum/effect renderer;
5. применяет opacity/blendMode;
6. для stateful children вызывает `tick`/`draw` в правильном порядке.

Важно: child renderer-ы должны использовать те же entry points, что обычные слои:

- spectrum child: `renderSpectrum(...)` или экземпляр renderer-а с resolved params;
- effect child: `effect.draw(...)` / `effect.tick(...)`;
- shape/text/image child: существующие helpers из `renderUtils`, если решим поддерживать.

## Spectrum или effect

### Композит как spectrum

Подходит для:

- несколько спектральных форм одновременно;
- bars + line + radial halo;
- разные spectrum styles с разными common settings;
- визуально главный объект - частотное распределение.

Ограничения:

- children лучше ограничить `type: 'spectrum'` и небольшим числом secondary effects;
- если добавить fire/smoke/heart как главный объект, это уже будет не spectrum;
- в UI пользователь ожидает spectrum controls, а не "мини-сцену".

### Композит как effect

Подходит для:

- "обложечные" визуалы;
- сцены с glow, particles, symbols, waveform, halo;
- эффект, где спектр - один из источников, но не единственный смысл.

Ограничения:

- если effect использует spectrum внутри, нужен `usesSpectrum: true`;
- общий spectrum preprocessing должен применяться единообразно;
- нельзя дублировать `floorCut`/`power` в params каждого child без причины.

## Экспорт из текущей сцены

Admin exporter можно развить в два режима:

1. **Export Current Spectrum Preset**
   - то, что уже делаем: один spectrum style.

2. **Export Selected Layers As Composite**
   - берет несколько выбранных слоев проекта;
   - нормализует их в `children`;
   - предлагает `kind: 'spectrum' | 'effect'`;
   - генерирует registry entry.

Для MVP можно брать:

- все видимые слои;
- или только выделенный слой + слои, помеченные флагом "include in composite";
- или временно все слои проекта, кроме image/text, чтобы не решать asset-проблемы.

## Что надо добавить в кодовую базу

### 1. Общий renderer-адаптер

Нужен модуль примерно уровня `shared/composite/CompositeRenderer.ts`.

Он должен жить в `shared`, потому что нужен:

- frontend preview;
- frontend live worker;
- offline render worker;
- backend render worker.

### 2. Registry для composite definitions

Варианты:

- отдельный `COMPOSITE_REGISTRY`;
- или расширить `SPECTRUM_REGISTRY` / `EFFECT_REGISTRY`, чтобы definition мог иметь `children`.

Лучше начать с отдельного registry, а потом адаптировать:

- `getCompositeAsSpectrumDefinition(id)`;
- `getCompositeAsEffectDefinition(id)`.

Так меньше риск сломать текущие spectrum/effect contracts.

### 3. Stateful lifecycle

Самая важная техническая часть.

Сейчас stateful effects имеют состояние и участвуют в:

- live preview;
- offline renderer;
- backend segmented render;
- pre-simulation для server render.

Если composite содержит stateful child, composite renderer тоже должен считаться stateful. Его state должен включать state каждого child:

```ts
type CompositeState = {
  children: Record<string, EffectState>;
};
```

Иначе серверный segmented render может дать разрывы между сегментами.

### 4. Preview renderer

Модалка выбора сейчас создает renderer по item id. Для composite нужно:

- чтобы `createRenderer(id)` возвращал renderer, который умеет рисовать children;
- fake audio data уже достаточно богатая, но надо убедиться, что children получают все поля;
- preview не должен запускать тяжелые stateful эффекты без ограничения.

### 5. Схема параметров

Есть два подхода:

**A. Ничего не экспонировать**

Композиция полностью зафиксирована. Это проще и подходит для "пресетов как продуктов".

**B. Экспонировать curated controls**

Например:

- `intensity`;
- `density`;
- `rotationSpeed`;
- `glow`;
- `complexity`.

Эти параметры не обязаны напрямую совпадать с child params. Они могут мапиться на несколько children.

Это лучше UX, но требует binding layer:

```ts
bindings: {
  intensity: [
    { child: 'orbit', path: 'spectrumCommon.amplitude', scale: [0.6, 1.4] },
    { child: 'halo', path: 'params.glowStrength', scale: [0.2, 1.0] },
  ];
}
```

Для MVP лучше начать без bindings или с очень простым `paramsOverrides`.

## Подводные камни

### 1. Размывание границы spectrum/effect

Если разрешить "все подряд как спектр", модалка спектров быстро станет свалкой эффектов.

Нужно правило:

- composite в `SPECTRUM_REGISTRY` только если главный визуальный объект - частотная форма;
- все сцены/образы идут в effects.

### 2. Производительность

Один composite может внутри рисовать 5-8 renderer-ов. Для пользователя это выглядит как один слой, но для GPU/CPU это несколько слоев.

Нужны ограничения:

- `complexityCost` в definition;
- лимит children;
- предупреждения в render preflight;
- возможно `previewQuality` для карточек модалки.

### 3. Stateful render на сервере

Это главный риск.

Если composite содержит `colorsmoke`, `fire`, `aurorabloom`, `neonorbital`, `pulsehalo` или другой stateful effect, server render должен:

- включить composite в pre-simulation;
- уметь получить/set state composite-а;
- учитывать child states при сегментации.

Без этого локальный preview будет нормальным, а server export может иметь скачки.

### 4. Несовпадение frontend/backend

Composite renderer должен быть shared-only и не зависеть от DOM.

Нельзя в composite child ссылаться на:

- `HTMLImageElement`;
- browser-only APIs;
- CSS;
- загрузку внешних assets в draw path.

Для image/text support нужны отдельные правила asset packaging. Для MVP лучше не включать image children.

### 5. Палитры

Если каждый child использует свою palette, пользовательская palette может перестать иметь смысл.

Нужны режимы:

- `parent`: child берет palette слоя;
- `fixed`: child использует зашитую palette;
- `shifted`: child берет parent palette, но с offset/range;
- `mono`: child берет один цвет из parent palette.

По умолчанию лучше `parent`, иначе preset плохо интегрируется в существующий palette UI.

### 6. Blend modes и post FX

Blend mode внутри composite может сильно менять картинку. Но внешний слой тоже имеет blend mode.

Нужно разделять:

- internal child blend modes;
- external layer blend mode.

Нельзя просто смешать их в одно поле.

### 7. Timeline и layer controls

Если composite - один layer, то timeline у него один.

Child-level timeline внутри composite лучше не поддерживать на старте. Иначе появится скрытая timeline-сцена внутри одного слоя, которую пользователь не может нормально редактировать.

### 8. Экспорт "из текущего проекта"

Текущие project layers содержат много полей, которые не должны попадать в registry:

- `id`;
- `visible`;
- `startTime`/`endTime`;
- image data URLs;
- project-specific transform если он был случайным;
- layer sensitivity если это не задумано как часть пресета.

Экспортер должен явно фильтровать поля.

### 9. Hidden params

Для composite hidden params сложнее:

- есть hidden params всего composite;
- есть hidden child params;
- есть params, измененные через binding.

Для MVP лучше экспортировать children fully fixed и не показывать child params вообще.

### 10. Undo/redo и сохранение проектов

Если composite хранится как обычный `effect` или `spectrum` style, undo/redo почти не меняется.

Если позволить пользователю "раскрыть" composite в отдельные слои, это уже отдельная операция project mutation и ее надо класть в undo stack.

## MVP-план

### Шаг 1. Stateless composite spectrum

Поддержать только:

- `kind: 'spectrum'`;
- children только `type: 'spectrum'`;
- без image/text/shape;
- без stateful effects;
- fixed child params;
- parent palette.

Этого хватит для:

- bars + line;
- radial + dots;
- orbit + mirrored line;
- несколько StudioSpectrum variants в одном style.

### Шаг 2. Composite effect без stateful children

Добавить:

- `kind: 'effect'`;
- stateless effects;
- shape helpers, если нужно;
- `usesSpectrum` для эффектов, где есть spectrum children.

### Шаг 3. Stateful composite effect

Добавить:

- `getState` / `setState` для composite renderer;
- child state map;
- поддержку в server pre-simulation;
- complexity cost.

### Шаг 4. Admin exporter

Добавить экспорт:

- selected layers -> composite definition;
- выбор kind;
- имя registry key;
- фильтр children;
- опции "include transform", "include palette", "include layer audio settings".

## Рекомендуемый формат registry entry для MVP

```ts
neonReactor: {
  kind: 'spectrum',
  icon: 'R',
  label: { en: 'Neon Reactor', ru: 'Neon Reactor' },
  audioBias: { bassBoost: 1.1, trebleBoost: 0.9, speed: 1 },
  children: [
    {
      id: 'orbit',
      type: 'spectrum',
      renderer: 'studio',
      opacity: 0.9,
      blendMode: 'screen',
      spectrumCommon: { floorCut: 0.42, power: 2.2, amplitude: 1 },
      params: {
        layout: 'radial',
        renderMode: 'bars+line',
        rotate: true,
        rotationSpeed: 1.1
      }
    },
    {
      id: 'line',
      type: 'spectrum',
      renderer: 'studio',
      opacity: 0.65,
      blendMode: 'lighter',
      spectrumCommon: { floorCut: 0.3, power: 1.8, amplitude: 0.8 },
      params: {
        layout: 'cartesian',
        renderMode: 'line',
        mirror: true,
        lineWidth: 3
      }
    }
  ]
}
```

## Что не стоит делать на старте

- Не делать composite из произвольного full project JSON.
- Не поддерживать image children до решения asset packaging.
- Не позволять child timeline внутри одного composite layer.
- Не смешивать child params с top-level params без binding layer.
- Не добавлять stateful effects, пока server pre-simulation не умеет composite state.
- Не называть все composite "spectrum"; часть должна быть `effect`.

## Итог

Идея правильная, но это уже не просто "preset на базе renderer-а", а новый уровень abstraction: **композитный renderer**.

Самый безопасный путь:

1. начать с stateless composite spectrum из нескольких spectrum children;
2. хранить definition в shared registry;
3. рендерить через общий `CompositeRenderer`;
4. показывать в модалке как обычный spectrum style;
5. позже расширить до composite effects и stateful children.

Главный архитектурный риск - server render state. Пока composite не умеет корректно сохранять и восстанавливать state всех children, лучше не включать внутрь stateful effects.
