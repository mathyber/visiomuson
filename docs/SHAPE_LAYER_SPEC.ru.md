?# ТЗ: Shape Layer (слои-фигуры)

**Дата:** 2026-04-16  
**Статус:** реализовано (MVP)  
**Приоритет:** выполненный функциональный блок из `FEATURE_GAPS.md` п. 1.4

> **⚠️ Устарело по форме данных (актуализация 2026-07-16).** Этот документ фиксирует UX-решения
> MVP (набор фигур, логика заливки/обводки/повтора/пульсации) — они остаются верными. Но
> конкретная форма полей ниже (`layerType: 'shape'` как поле `Layer`, вложенные объекты
> `shapeStyle`/`shapeGeometry`/`shapeRepeat`/`shapeAudio`) устарела: после module-chain миграции
> тип генератора хранится в `layer.modules[0].type` (читается через `resolveGeneratorType()`), а
> все поля фигуры собраны в один плоский `Layer.shapeParams` без вложенных объектов (плюс
> `distributionMode`/`jitter`/`autoFitToCanvas`/`seed` из `shapeRepeat` ниже были выкинуты как
> мёртвый код — `drawShape` их не читал). Актуальная форма — `docs/CURRENT_FUNCTIONALITY.md` §3.7,
> технические детали миграции — `CLAUDE.md`. Также §6.2 ниже упоминает "4 рендер-пайплайна" —
> сейчас их 2 (`VisualizerEngine.ts` + `OfflineRenderWorker.ts`), `VisualizerWorker.ts` как
> отдельный контекст не существует.

---

## 1. Цель

Добавить в редактор новый тип слоя `shape`, который позволяет рисовать простые геометрические примитивы без загрузки изображений и без создания отдельного полноэкранного эффекта.

Shape layer должен закрывать такие сценарии:

- прямоугольник, круг, линия, многоугольник как самостоятельный объект сцены
- заливка, только обводка или комбинация заливки и обводки
- одна фигура или повтор множества фигур в одном слое
- аудио-реактивность без создания отдельного effect-layer
- полная совместимость с текущими `opacity / blendMode / transform / crop / timeline / postFx`

---

## 2. Почему это должен быть отдельный тип слоя

Рекомендуемое решение: **не делать shape как `effect`**.

Причины:

- текущие `effect`-слои по смыслу являются генераторами полноэкранной картинки
- shape по смыслу ближе к `image` и `text`: это объектный слой с геометрией и стилем
- фигурам нужны параметры `fill / stroke / size / count / layout`, которые плохо ложатся в существующую модель effect-параметров
- отдельный `shape` layer проще поддерживать в UI, в сериализации и в рендере

Итоговое решение:

- новый `layerType: 'shape'`
- внутри него параметр `shapeKind`, а не отдельный тип слоя на каждую фигуру

---

## 3. Область MVP

В первую версию входят:

- `shapeKind: 'rect' | 'ellipse' | 'line' | 'polygon'`
- режим отрисовки:
  - `fill`
  - `stroke`
  - `fill+stroke`
- один shape-layer может работать в двух режимах:
  - `distributionMode: 'single'`
  - `distributionMode: 'repeat'`
- для `repeat` поддерживаются layout:
  - `grid`
  - `radial`

В MVP **не входят**:

- shape-mask для других слоев
- boolean-операции между фигурами
- bezier/path editor
- произвольные SVG-path
- keyframes для shape-параметров
- физика и particle-like поведение

---

## 4. Пользовательская модель

Shape layer должен восприниматься как "один объект или один паттерн объектов".

Поддерживаемые сценарии:

- "нарисовать одну рамку по центру"
- "сделать пульсирующий круг"
- "положить 10 треугольников в ряд или по кругу"
- "заполнить экран сеткой квадратов"
- "сделать только контур без заливки"

Shape layer не должен требовать от пользователя понимания внутренней математики размещения. Управление должно идти через понятные поля:

- тип фигуры
- один объект или повтор
- стиль заливки/обводки
- размер
- количество
- схема раскладки

---

## 5. Модель данных

Ниже рекомендованная структура `ShapeLayer`. Это не финальный код, а целевая схема полей.

```ts
type ShapeKind = 'rect' | 'ellipse' | 'line' | 'polygon';
type ShapeRenderMode = 'fill' | 'stroke' | 'fill+stroke';
type ShapeDistributionMode = 'single' | 'repeat';
type ShapeLayout = 'grid' | 'radial';
type ShapePulseMode = 'none' | 'scale' | 'strokeWidth' | 'fillOpacity';
type ShapeLineCap = 'butt' | 'round' | 'square';

type ShapeStyle = {
  renderMode?: ShapeRenderMode;
  fillColor?: string;
  fillOpacity?: number;      // 0..1
  strokeColor?: string;
  strokeOpacity?: number;    // 0..1
  strokeWidth?: number;      // normalized UI units
};

type ShapeGeometry = {
  width?: number;            // normalized relative units
  height?: number;           // normalized relative units
  cornerRadius?: number;     // rect only
  sides?: number;            // polygon only, 3..16
  innerRadiusRatio?: number; // optional, reserved for star-like shapes later
  lineCap?: ShapeLineCap;    // line only
};

type ShapeRepeat = {
  distributionMode?: ShapeDistributionMode;
  repeatCount?: number;      // active only for repeat
  layout?: ShapeLayout;
  gapX?: number;
  gapY?: number;
  radialRadius?: number;
  radialStartAngle?: number;
  jitter?: number;
  autoFitToCanvas?: boolean;
  seed?: number;
};

type ShapeAudio = {
  pulseMode?: ShapePulseMode;
  pulseAmount?: number;
};

type ShapeLayer = LayerBase & {
  layerType: 'shape';
  shapeKind: ShapeKind;
  shapeStyle?: ShapeStyle;
  shapeGeometry?: ShapeGeometry;
  shapeRepeat?: ShapeRepeat;
  shapeAudio?: ShapeAudio;
};
```

### 5.1. Что важно в этой модели

- `shapeKind` задает базовую геометрию
- `renderMode` отвечает за заливку/обводку
- `distributionMode` отделяет "одна фигура" от "паттерна фигур"
- `repeatCount` сам по себе не используется без `distributionMode: 'repeat'`
- `layout` делает размещение предсказуемым

Такой дизайн лучше, чем просто добавить поле `count`, потому что "10 фигур" без явного layout быстро превращается в неуправляемую магию.

---

## 6. Правила рендера

### 6.1. Общий принцип

Shape layer рендерится как объектный слой, аналогично `image` и `text`.

Порядок:

1. проверить видимость, timeline и opacity
2. применить per-layer audio overrides
3. применить layer transform
4. построить геометрию shape в логическом пространстве canvas
5. отрисовать fill/stroke
6. применить crop
7. применить postFx
8. скомпозить слой в общий canvas

### 6.2. Координатная модель

Рекомендуемый подход:

- shape рисуется в локальной системе координат вокруг центра canvas
- позиция, масштаб, вращение, mirror берутся из уже существующего `transform`
- не добавлять в MVP отдельные `x/y/rotation` только для shape

Это уменьшает число новых сущностей и позволяет reuse текущей логики рендера во всех 4 пайплайнах:

- `VisualizerEngine`
- `VisualizerWorker`
- `OfflineRenderWorker`

### 6.3. Repeat-режим

`distributionMode: 'repeat'` создает несколько экземпляров одного примитива в рамках одного слоя.

Поддержка в MVP:

- `grid`
  - размещение по строкам и колонкам
  - шаг регулируется через `gapX / gapY`
  - при `autoFitToCanvas = true` сетка автоматически масштабируется под видимую область
- `radial`
  - экземпляры распределяются по окружности
  - центр общий
  - радиус и стартовый угол задаются параметрами

`repeatCount` должен работать так:

- минимум 1
- верхний лимит в MVP рекомендуется ограничить, например `200`
- если лимит превышен, значение clamp-ится в UI и на backend parse stage

---

## 7. Правила стиля

Shape layer обязан поддерживать три режима:

- `fill`
- `stroke`
- `fill+stroke`

### 7.1. Fill

- используется `fillColor + fillOpacity`
- для `line` режим `fill` недоступен и автоматически деградирует в `stroke`

### 7.2. Stroke

- используется `strokeColor + strokeOpacity + strokeWidth`
- `strokeWidth` должен быть масштабируемым и давать одинаково ожидаемое поведение в preview и export

### 7.3. Fill + Stroke

- сначала fill, потом stroke

---

## 8. Аудио-реактивность

В MVP рекомендуется поддержать только простую и предсказуемую реактивность.

Рекомендуемые режимы:

- `none`
- `scale`
- `strokeWidth`
- `fillOpacity`

Для первой реализации минимально достаточно:

- `none`
- `scale`

Почему:

- это быстро объясняется пользователю
- хорошо сочетается с уже существующей моделью `pulse`
- не требует сложных зависимостей между параметрами

Режимы `strokeWidth` и `fillOpacity` можно включить сразу, если реализация не раздует UI и тестовую матрицу.

---

## 9. UX и панель настроек

В `LayersSidebar` новый слой должен выглядеть как самостоятельный тип рядом с:

- `effect`
- `image`
- `text`

Кнопка добавления:

- `+ Shape`

### 9.1. Порядок секций в sidebar

Рекомендуемый порядок:

1. тип фигуры
2. стиль
3. геометрия
4. размещение
5. анимация / аудио
6. appearance
7. audio overrides
8. transform
9. crop

### 9.2. UX-уточнения (реализовано)

- Все новые слайдеры в shape-секции имеют кнопку сброса (reset) рядом со значением, как в остальных частях редактора.
- В UI для shape используется термин `непрозрачность` (например, «Непрозрачность заливки», «Непрозрачность обводки»), а не `прозрачность`.

### 9.3. Поведение UI

- для `single` скрывать все поля repeat/layout
- для `repeat` показывать `repeatCount` и `layout`
- для `rect` показывать `cornerRadius`
- для `polygon` показывать `sides`
- для `line` показывать `lineCap`, скрывать fill-настройки

UI должен быть условным и коротким. Нельзя показывать пользователю весь набор параметров одновременно.

---

## 10. Рекомендованные дефолты

При создании нового shape-layer:

```ts
{
  layerType: 'shape',
  shapeKind: 'rect',
  shapeStyle: {
    renderMode: 'fill+stroke',
    fillColor: '#ffffff',
    fillOpacity: 0.18,
    strokeColor: '#ffffff',
    strokeOpacity: 1,
    strokeWidth: 4,
  },
  shapeGeometry: {
    width: 35,
    height: 35,
    cornerRadius: 0,
    sides: 5,
    lineCap: 'round',
  },
  shapeRepeat: {
    distributionMode: 'single',
    repeatCount: 1,
    layout: 'grid',
    gapX: 12,
    gapY: 12,
    radialRadius: 25,
    radialStartAngle: 0,
    jitter: 0,
    autoFitToCanvas: false,
    seed: 1,
  },
  shapeAudio: {
    pulseMode: 'scale',
    pulseAmount: 0.3,
  }
}
```

---

## 11. План реализации

### Этап 1. MVP

- добавить `layerType: 'shape'` во frontend и backend типы
- добавить backend parse/normalize/clamp
- добавить кнопку создания shape-layer
- реализовать рендер:
  - `rect`
  - `ellipse`
  - `line`
  - `polygon`
- реализовать `fill / stroke / fill+stroke`
- реализовать `distributionMode: 'single'`
- реализовать `distributionMode: 'repeat'` для:
  - `grid`
  - `radial`
- подключить shape-layer ко всем 4 рендер-контекстам

### Этап 2. Улучшение выразительности

- `strokeWidth`/`fillOpacity` как pulse-mode
- `jitter`
- `autoFitToCanvas`
- `innerRadiusRatio` и поддержка star-like shapes

### Этап 3. Продвинутые сценарии

- shape-mask
- arc/ring
- random layout
- keyframes для shape-параметров

---

## 12. Критерии приемки

Функция считается реализованной, если:

- пользователь может создать новый shape-layer из UI
- shape-layer сохраняется в проект и корректно восстанавливается
- доступны режимы `fill`, `stroke`, `fill+stroke`
- доступны минимум 4 фигуры: `rect`, `ellipse`, `line`, `polygon`
- доступен режим `single`
- доступен режим `repeat` минимум с `grid` и `radial`
- `repeatCount` работает предсказуемо и ограничен сверху
- shape-layer корректно работает с:
  - `opacity`
  - `blendMode`
  - `transform`
  - `crop`
  - `timeline`
  - `postFx`
  - `layerSensitivity`
  - `layerSmoothing`

---

## 13. Что не стоит делать в первой версии

- не смешивать shape-layer с effect-layer
- не вводить произвольные SVG paths
- не делать безlayout-режим "count без правил размещения"
- не перегружать MVP десятью видами реактивности
- не вводить отдельную внутреннюю систему координат, дублирующую текущий `transform`

---

## 14. Итоговое решение

Оптимальная архитектура:

- отдельный `shape` layer type
- один универсальный слой с `shapeKind`
- стиль через `fill / stroke / fill+stroke`
- множественные фигуры через `distributionMode: 'repeat'`
- размещение через явный `layout`, а не через абстрактный `count`

Это дает лучший баланс между:

- простотой UX
- чистотой модели данных
- предсказуемостью рендера
- возможностью масштабировать фичу дальше без переписывания архитектуры
