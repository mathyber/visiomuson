?# Гайд по эффектам и спектрам

Эффекты и спектры реализуются в `frontend/src/visualizer/shared/` и используются во всех средах рендера:

- live preview: `frontend/src/visualizer/VisualizerEngine.ts`
- export/recording worker: `frontend/src/offline/OfflineRenderWorker.ts`


- `frontend/src/visualizer/shared/effects/*` и `frontend/src/visualizer/shared/effects/registry.ts` для слоёв-генераторов типа `'effect'`
- `frontend/src/visualizer/shared/spectrum/*` и `frontend/src/visualizer/shared/spectrum/registry.ts` для слоёв-генераторов типа `'spectrum'`

(Тип генератора слоя читается через `resolveGeneratorType(layer)`, не поле `layerType` — см. `CLAUDE.md` → "Module-chain migration".)

## Что Называется Эффектом, Спектром И Пресетом

В проекте есть три разных вида работы, которые нельзя смешивать.

**Новый effect** — отдельная аудио-реактивная визуальная сцена или образ. Он живёт в `frontend/src/visualizer/shared/effects/MyEffect.ts`, регистрируется в `EFFECT_REGISTRY` и выбирается в слое-генераторе типа `'effect'`.

Примеры: `heartpulse`, `fire`, `colorsmoke`, `hypnovortex`, `neonorbital`.

**Новый spectrum renderer** — новая TypeScript-реализация отрисовки частотного спектра. Это именно новый `.ts` файл в `frontend/src/visualizer/shared/spectrum/` с классом renderer-а и собственной `SpectrumDefinition`, а не набор настроек для существующего Studio Spectrum. Он регистрируется в `SPECTRUM_REGISTRY` и выбирается в слое-генераторе типа `'spectrum'`.

Примеры базовых renderer-ов: `bars`, `circular`, `studio`.

**Новый spectrum preset** — сохранённая конфигурация существующего renderer-а, чаще всего `studio`. Пресет не добавляет новую реализацию отрисовки. Он создаёт отдельный пункт выбора спектра через запись в `SPECTRUM_REGISTRY`, которая наследует существующую реализацию через `baseStyle` и задаёт `spectrumCommonDefaults`, `paramsDefaults`, `hiddenParams`.

Примеры preset-записей: `radialLineSpectrum`, `radialAreaSpectrum`, `radialPointSpectrum`.

Если задача звучит как "сделать новый вид спектра" или "создать спектр", сначала уточни смысл:

- нужна новая геометрия/алгоритм отрисовки, которого нет в `StudioSpectrum` — делай новый spectrum renderer;
- нужно сохранить удачные настройки `StudioSpectrum` как отдельный пункт в списке — делай spectrum preset;
- нужен визуальный образ, где спектр только управляет поведением — делай effect.

## Структура Слоя

Генератор `'spectrum'` используется, когда главным визуальным объектом является частотная форма музыки. Дискриминатор генератора хранится в `layer.modules[0].type` (читается через `resolveGeneratorType(layer)`), а не как отдельное поле на слое — но собственные поля спектра/эффекта остаются плоскими, как показано ниже:

```ts
// layer.modules === [{ type: 'spectrum', ... }]
type SpectrumLayerFields = {
  spectrumStyle: SpectrumStyle;
  spectrumCommon?: SpectrumCommonSettings;
  spectrumParams?: Record<string, unknown>;
};
```

Генератор `'effect'` используется, когда главным объектом является самостоятельная сцена, форма или мотив, а аудио управляет ими.

```ts
// layer.modules === [{ type: 'effect', ... }]
type EffectLayerFields = {
  effect: EffectName;
  effectSpectrumCommon?: SpectrumCommonSettings;
  effectParams?: Record<string, unknown>;
};
```

Правило выбора:

- пользователь выбирает стиль отображения частот — `spectrum`;
- пользователь выбирает визуальный образ — `effect`;
- наличие `octaveBands` внутри кода само по себе не делает слой спектром.

## AudioData

Каждый `draw()` и `tick()` получает `AudioData` (актуальное определение — `frontend/src/visualizer/shared/audioData.ts`).

```ts
interface AudioData {
  frequencies: Float32Array;
  waveform: Float32Array;
  octaveBands: Float32Array;    // 30 x 1/3-octave bands (20 Hz — 20 kHz)

  bass: number;
  mid: number;
  treble: number;
  subBass: number;    // 20-60 Hz — тело кика
  presence: number;   // 2-5 kHz — вокал, гитарная атака
  air: number;         // 10 kHz+ — тарелки, shimmer

  spectralCentroid: number;   // центр тяжести спектра (0=бас, 1=верх)
  spectralFlux: number;       // скорость изменения спектра за кадр (атаки)
  spectralRolloff: number;    // позиция 85%-й энергии, 0-1
  spectralRolloffHz: number;
  spectralFlatness: number;   // 0-1, 1 = шумно/плоско
  spectralSpread: number;
  spectralSkewness: number;
  spectralKurtosis: number;

  energy: number;
  energySmoothed: number;     // ~200мс сглаженная громкость
  energySlope: number;
  crestFactor: number;
  loudnessDb: number;
  dynamicRangeDb: number;
  deltaTime: number;           // секунд на кадр — для FPS-независимой анимации

  onsetStrength: number;      // спектральный onset (транзиент)
  kick: number;                // 40–120 Hz
  snare: number;               // ~180–2500 Hz
  hat: number;                 // ~6–12 kHz
  transientRate: number;       // плотность недавних транзиентов
  novelty: number;             // подсказка смены раздела/динамики

  pitchHz: number;
  pitchClass: number;          // 0-11 (C..B), -1 если неизвестно
  pitchConfidence: number;
  tonalRatio: number;          // 0-1, 1 = тонально
  noiseRatio: number;          // 0-1, 1 = шумно

  // ── Crossing-детекторы, см. раздел ниже ──────────────────────────────────
  rawOctaveBands: Float32Array;
  crossings: Array<{ active: boolean; level: number }>;
}
```

Практика:

- `octaveBands` — основной выбор для музыкальных спектров, столбцов, радиальных форм и halo-геометрии;
- `frequencies` — низкоуровневый FFT-массив, нужен только для нестандартной спектральной обработки;
- `waveform` — временная форма сигнала, подходит для осциллограмм;
- `energySmoothed` — плавная громкость, удобна для масштаба и фона;
- `spectralFlux`, `onsetStrength` — короткие акценты и вспышки;
- `kick`/`snare`/`hat` — узкополосные перкуссионные акценты, если не нужен произвольный частотный диапазон crossing-детектора;
- `spectralCentroid` — тембр/яркость звука, удобно для цвета (тёплый бас-хэви ↔ холодный звонкий);
- `tonalRatio`/`noiseRatio` — мелодично vs шумно, для переключения "характера" эффекта;
- `deltaTime` — нормализация движения, если скорость не должна зависеть от FPS;
- `crossings` — дискретные пороговые события, см. "Crossing-детекторы" ниже.

## Crossing-Детекторы

Основной способ дать эффекту дискретный аудио-триггер ("удар") — не отдельное поле `AudioData`, а project-level список детекторов.

`CrossingConfig` (`frontend/src/visualizer/shared/audioDefaults.ts`):

```ts
interface CrossingConfig {
  label: string;
  freqMin: number;    // 0-1 позиция левой границы зоны в 30 октавных полосах
  freqMax: number;    // 0-1 позиция правой границы
  threshold: number;  // 0-1 сырой уровень (шкала rawOctaveBands)
  hysteresis: number; // дед-бэнд для выхода из "above"
  holdFrames: number; // сколько кадров держать active=true после срабатывания
}
```

Список детекторов настраивается один раз на проект (не на слой). За кадр `frontend/src/visualizer/shared/audioAnalysis.ts` считает по каждому детектору `{ active, level }` (schmitt-триггер с hold; `level` — сырой максимум в зоне, без сглаживания) и кладёт результат в `AudioData.crossings[]`.

Слой выбирает, каким детектором(-ами) реагировать, через `layer.crossingSources: number[]` (пусто = детектор 0). Движок (`VisualizerEngine.ts`) прокидывает это в `effectParams.crossingSources`, а эффект внутри `draw()`/`tick()` вызывает:

```ts
import { resolveCrossings } from '../renderUtils.js';

const { active, level } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
```

Реальный пример — `frontend/src/visualizer/shared/effects/HeartPulseEffect.ts:210`. Если у слоя выбрано несколько детекторов, `resolveCrossings` агрегирует их через `active = OR`, `level = max`.

`level` — мгновенный сырой уровень зоны детектора (может дрожать по кадрам). Если нужна плавная непрерывная модуляция, сглаживай `level` самостоятельно внутри эффекта (как `energySmoothed` в `audioAnalysis.ts`).

## Общие Настройки Спектра

Общие настройки спектральной обработки описаны в `frontend/src/visualizer/shared/spectrum/common.ts`:

```ts
type SpectrumCommonSettings = {
  floorCut?: number;
  power?: number;
  amplitude?: number;
};
```

Они применяются до вызова renderer-а или effect-а через `applySpectrumCommonSettings(...)`.

Не добавляй `spectrumFloorCut`, `spectrumPower` или похожие общие поля в `effectParams` и `spectrumParams`. Для них есть отдельные поля:

- `layer.spectrumCommon` у spectrum-слоя;
- `layer.effectSpectrumCommon` у effect-слоя с `usesSpectrum: true`.

`spectrumParams` и `effectParams` предназначены только для параметров конкретной реализации: геометрии, режима отрисовки, цвета, инерции, поведения частиц и т.п.

## Новый Effect

Создай файл `frontend/src/visualizer/shared/effects/MyEffect.ts`.

```ts
import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const radiusScale = typeof params.radiusScale === 'number' ? params.radiusScale : 1;
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, (40 + data.energy * 120) * radiusScale, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const myEffectDefinition = {
  ctor: MyEffect,
  icon: 'o',
  label: { en: 'My Effect', ru: 'Мой эффект' },
  category: 'geometry',
  audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
  params: {
    radiusScale: {
      type: 'number',
      label: { en: 'Radius', ru: 'Радиус' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
```

Зарегистрируй definition в `frontend/src/visualizer/shared/effects/registry.ts`:

```ts
import { myEffectDefinition } from './MyEffect.js';

export const EFFECT_REGISTRY = reg({
  // ...
  myeffect: myEffectDefinition,
});
```

После этого автоматически работают:

- тип `EffectName`;
- создание instance через `createEffectInstance`;
- picker в UI, включая группировку по `category`;
- передача `effectParams` во все render-контексты.

(Бэкенд про эффекты не знает — `/api/config` отдаёт только палитры, серверной валидации `layer.effect` нет.)

Чеклист:

```txt
[ ] frontend/src/visualizer/shared/effects/MyEffect.ts
[ ] frontend/src/visualizer/shared/effects/registry.ts
```

### Категория В Picker UI

`category` в definition определяет, в какую секцию попадёт эффект в модалке выбора (`EffectPickerModal` → `VisualPickerModal`). Значения (`EffectCategory` в `frontend/src/visualizer/shared/effects/definitions.ts`, порядок секций — `EFFECT_CATEGORY_ORDER`):

- `particles` — частицы, дым, огонь, звёзды/искры (система частиц как таковая);
- `weather` — погодные и стихийные явления: снег, дождь, молния, иней (выделено из `particles` отдельной категорией);
- `geometry` — геометрические паттерны, фигуры, ленты, орбиты, абстрактная графика;
- `perspective` — псевдо-3D/варп-сцены и туннели с полётом камеры;
- `light` — свет, лазеры, сияние, призмы;
- `beat` — вспышки/пульсации, завязанные на бит как на главный визуальный триггер;
- `overlay` — постпроцесс-оверлеи поверх остальной композиции (glitch и т.п.), не самостоятельная сцена.

Отдельной категории `spectrum` для эффектов больше нет — `Waveform` относится к `geometry`; спектральные визуализации как таковые — это генератор `'spectrum'` (не `'effect'`), см. следующий раздел.

Порядок и подписи секций — в `EFFECT_CATEGORY_ORDER` / `EFFECT_CATEGORY_LABELS` (`frontend/src/visualizer/shared/effects/registry.ts`). Поле необязательное: без `category` эффект всё равно попадёт в picker, но окажется в безымянной секции в конце списка — на новых эффектах категорию лучше проставлять сразу.

`adminOnly` эффекты (сейчас `testeffect`, `audiofields`, `renderdiagnostics`, `blazeshards`, `frostweb`) в группировку по категориям не участвуют — они всегда уходят в отдельную секцию администратора, `category` им не нужен.

### Effect С Внутренним Состоянием

Если effect хранит частицы, сетку, фазы или другие данные между кадрами, добавь в definition `stateful: true` и реализуй:

- `tick()` — обновляет состояние без canvas;
- `getState()` — отдаёт JSON-совместимый снимок состояния;
- `setState()` — восстанавливает снимок состояния.


В `tick()` нельзя обращаться к canvas. Данные вроде `Uint8Array` нужно сериализовать через `Array.from()`.

### Effect, Который Использует Спектр

Если effect остаётся визуальным образом, но внутри использует `octaveBands` или `frequencies`, добавь в definition:

```ts
export const myEffectDefinition = {
  // ...
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.1,
    amplitude: 1,
  },
  params: {
    // только параметры самого эффекта
  },
} satisfies EffectDefinition;
```

Это включает отдельный блок `effectSpectrumCommon` в UI и применяет общий spectrum preprocessing до `draw()` / `tick()`.

Чеклист остаётся тем же:

```txt
[ ] frontend/src/visualizer/shared/effects/MyEffect.ts
[ ] frontend/src/visualizer/shared/effects/registry.ts
```

## Новый 3D Effect

Генератор `'3d'` — WebGL/three.js-аналог обычного effect-а, добавляется тем же способом: один новый файл + одна строка в реестре.

Живёт отдельно от `frontend/src/visualizer/shared/` (в `frontend/src/visualizer/threeDEffects/`), потому что зависит от `three` — хотя после переноса `shared/` в `frontend/` (см. CLAUDE.md) бэкенд теперь в принципе не видит ни 2D, ни 3D эффекты.

Создай файл `frontend/src/visualizer/threeDEffects/MyScene.ts`.

```ts
import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import { BaseThreeDScene, type ThreeDEffectDefinition, type ThreeDEffectParams } from './BaseThreeDScene.js';

export class MyScene extends BaseThreeDScene {
  readonly name = 'My Scene';

  private mesh!: ThreeNS.Mesh;
  private material!: ThreeNS.MeshStandardMaterial;

  build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void {
    camera.position.set(0, 0, 6);
    this.material = new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.4 });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), this.material);
    scene.add(this.mesh);
  }

  update(camera: ThreeNS.PerspectiveCamera, timeSec: number, audioData: AudioData | null, palette: string[]): void {
    this.material.color.set(palette[0] ?? '#4fc3f7');
    this.mesh.rotation.y = timeSec * 0.5;
    this.mesh.scale.setScalar(1 + (audioData?.bass ?? 0) * 0.4);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

export const mySceneDefinition: ThreeDEffectDefinition = {
  ctor: MyScene,
  icon: '◆',
  label: { en: 'My Scene (3D)', ru: 'Моя сцена (3D)' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
  params: {},
};
```

Зарегистрируй definition в `frontend/src/visualizer/threeDEffects/registry.ts`:

```ts
import { mySceneDefinition } from './MyScene.js';

export const THREE_D_REGISTRY = reg({
  // ...
  myscene: mySceneDefinition,
});
```

После этого автоматически работают:

- тип `ThreeDEffectName`;
- picker в UI (модалка "Add Visual Layer", вместе с effect/spectrum, но технически отдельный генератор `'3d'`);
- живое превью карточки в picker-е и превью в шапке редактора слоя (`ThreeDPreviewRenderer`);
- живой рендер (`VisualizerEngine.ts`) и локальный экспорт/запись (`OfflineRenderWorker.ts`);
- покраска через палитру слоя (`layer.palette`/`customPalette`), включая проектный "заменить цвет везде" (`layerColorRemap.ts`), если в `params` есть поля `type: 'color'`.

`build()` вызывается один раз при создании/пересборке сцены — создавай там геометрию/материалы/светильники и настраивай камеру. `update()` вызывается каждый кадр — `timeSec` это прошедшее время аудио/превью (не wall-clock), поэтому движение должно быть чистой функцией от него и `audioData`, иначе превью/запись/экспорт разойдутся. Если параметр меняет структуру сцены (например количество объектов), переопредели `needsRebuild(params)` — иначе движок просто вызовет `update()` с новыми `params`, ничего не пересоздавая. Пример — `frontend/src/visualizer/threeDEffects/OrbitGridScene.ts`.

Чеклист:

```txt
[ ] frontend/src/visualizer/threeDEffects/MyScene.ts
[ ] frontend/src/visualizer/threeDEffects/registry.ts
```

## Новый Spectrum Renderer

Новый renderer нужен, когда существующий `StudioSpectrum` не может выразить требуемую геометрию или алгоритм.

Создай файл `frontend/src/visualizer/shared/spectrum/MySpectrum.ts`.

```ts
import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class MySpectrum extends BaseSpectrumRenderer {
  readonly name = 'My Spectrum';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const lineWidth = typeof params.lineWidth === 'number' ? params.lineWidth : 4;
    const spectrum = data.octaveBands;
    const step = width / Math.max(1, spectrum.length);

    ctx.strokeStyle = palette[0] ?? '#ffffff';
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let i = 0; i < spectrum.length; i++) {
      const x = i * step;
      const y = height * (1 - (spectrum[i] ?? 0));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export const mySpectrumDefinition = {
  ctor: MySpectrum,
  icon: '~',
  label: { en: 'My Spectrum', ru: 'Мой спектр' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.5,
    power: 2.2,
    amplitude: 1,
  },
  params: {
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина линии' },
      default: 4,
      min: 1,
      max: 24,
      step: 1,
    },
  },
} satisfies SpectrumDefinition;
```

Зарегистрируй renderer в `frontend/src/visualizer/shared/spectrum/registry.ts`:

```ts
import { mySpectrumDefinition } from './MySpectrum.js';

export const SPECTRUM_REGISTRY = reg({
  // ...
  mySpectrum: mySpectrumDefinition,
});
```

После этого автоматически работают:

- тип `SpectrumStyle`;
- список `spectrumStyles`;
- picker спектров;
- `renderSpectrum(...)` во всех фронтендных render-контекстах (preview, local export/recording);
- UI для `spectrumCommon` и `spectrumParams`.

(Бэкенд про спектры не знает — `/api/config` отдаёт только палитры.)

Чеклист:

```txt
[ ] frontend/src/visualizer/shared/spectrum/MySpectrum.ts
[ ] frontend/src/visualizer/shared/spectrum/registry.ts
```

Новый renderer получает данные уже после `spectrumCommon` preprocessing. Не читай из `params` общие поля `floorCut`, `power`, `amplitude`. `amplitude` передаётся renderer-у как служебный масштаб `__amplitudeScale`, если renderer использует эту договорённость.

## Новый Spectrum Preset

Preset нужен, когда реализация уже есть, а отличается только набор настроек. Это не новый renderer и не новый файл в `frontend/src/visualizer/shared/spectrum/`.

Обычный путь для администратора:

1. Создать или выбрать spectrum-слой в UI.
2. Выбрать `Studio Spectrum`.
3. Настроить `spectrumCommon` и `spectrumParams`.
4. В админском блоке `Spectrum preset` открыть экспорт.
5. Скопировать сгенерированную запись в `SPECTRUM_REGISTRY`.

Ручная форма записи выглядит так:

```ts
radialLineSpectrum: {
  ...studioSpectrumDefinition,
  baseStyle: 'studio',
  icon: '*',
  label: { en: 'Radial Line Spectrum', ru: 'Radial Line Spectrum' },
  spectrumCommonDefaults: {
    amplitude: 1.75,
    floorCut: 0.35,
    power: 4,
  },
  paramsDefaults: {
    layout: 'radial',
    renderMode: 'line',
    sampleCount: 256,
    mirror: true,
  },
  hiddenParams: [
    'layout',
    'renderMode',
    'sampleCount',
    'mirror',
  ],
},
```

Поля preset-а:

- `...studioSpectrumDefinition` — берёт существующий renderer и schema;
- `baseStyle: 'studio'` — говорит реестру, что это вариант `studio`, а не новая реализация;
- `spectrumCommonDefaults` — дефолты общих настроек спектра;
- `paramsDefaults` — дефолты параметров `StudioSpectrum`;
- `hiddenParams` — параметры, которые зафиксированы preset-ом и не должны редактироваться в UI;
- `hiddenCommonParams` — общие spectrum-поля, которые нужно скрыть для preset-а.

Чеклист:

```txt
[ ] frontend/src/visualizer/shared/spectrum/registry.ts
```

Если ты просто фиксируешь настройки `StudioSpectrum` как отдельный пункт выбора, не создавай `frontend/src/visualizer/shared/spectrum/MySpectrum.ts`.

## Параметры И Schema

`params` в effect и spectrum definition описывают UI и дефолты.

Поддерживаемые типы:

| `type` | Поля | UI |
|---|---|---|
| `number` | `default`, `min`, `max`, `step?`, `ui?`, `visibleWhen?`, `hidden?` | slider/input |
| `boolean` | `default`, `visibleWhen?`, `hidden?` | toggle |
| `color` | `default`, `visibleWhen?`, `hidden?` | color picker |
| `select` | `default`, `options`, `visibleWhen?`, `hidden?` | select |

В renderer/effect коде читай `params` с проверкой типа:

```ts
const speed = typeof params.speed === 'number' ? params.speed : 1;
const enabled = typeof params.enabled === 'boolean' ? params.enabled : false;
const mode = typeof params.mode === 'string' ? params.mode : 'normal';
```

`params` имеет тип `Record<string, unknown>`, поэтому приведение `as number` без проверки может сломать старые или повреждённые проекты.

## Где Поля Могут Потеряться


Для новых effect, spectrum renderer и spectrum preset это обычно не требуется: `effectParams`, `effectSpectrumCommon`, `spectrumCommon` и `spectrumParams` уже поддержаны.

## Рецепты

Дискретный триггер через crossing-детектор (см. раздел выше), реальный паттерн из `frontend/src/visualizer/shared/effects/HeartPulseEffect.ts:210`:

```ts
const { active, level } = resolveCrossings(data, params.crossingSources as number[] | undefined ?? []);
if (active) this.pulse = 1;
this.pulse *= 0.72;

const scale = 1 + this.pulse * level * 0.55;
```

Цвет по тембру (`spectralCentroid`), как в `frontend/src/visualizer/shared/spectrum/StudioSpectrum.ts:490` и `frontend/src/visualizer/shared/effects/PrismCurtainEffect.ts:71`:

```ts
const hue = 240 - data.spectralCentroid * 180;
ctx.fillStyle = `hsl(${hue}, 80%, ${5 + data.energySmoothed * 20}%)`;
```

Пульс по узкополосному `kick`, как в `frontend/src/visualizer/shared/effects/MandalaEffect.ts:102`:

```ts
const kick = clamp01(data.kick);
const baseR = maxR * (0.22 + kick * 0.06);
```

Сэмплирование `octaveBands` в произвольной точке:

```ts
function sampleSpectrum(spectrum: Float32Array, t: number): number {
  const scaled = Math.max(0, Math.min(1, t)) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}
```

Джиттер по тональности/шумности (`tonalRatio`/`noiseRatio`), реальный паттерн из `frontend/src/visualizer/shared/effects/AuroraBloom.ts`:

```ts
const noiseRatio = Number.isFinite(data.noiseRatio) ? data.noiseRatio : 0;
const phaseJitter = noiseRatio * timbreReactivity; // timbreReactivity — новый effectParam, 0 = без изменений
r.phase += (this.rand() - 0.5) * phaseJitter * 2 * dt;
```

Вторичный перкуссионный акцент (`snare`/`hat`) поверх основного `kick`, реальный паттерн из `frontend/src/visualizer/shared/effects/MandalaEffect.ts`:

```ts
const secondaryPunch = p.secondaryPercussion ? clamp01(data.snare) * 0.03 + clamp01(data.hat) * 0.015 : 0;
const baseR = maxR * (0.22 + kick * 0.06 + secondaryPunch + beat * 0.05);
```

Живой пример части полей `AudioData`: `frontend/src/visualizer/shared/effects/AudioFieldsDemoEffect.ts` (subBass, presence, air, spectralCentroid, spectralFlux, energySmoothed, crossings[0]). Полный readout буквально всех полей — admin-эффект `frontend/src/visualizer/shared/effects/RenderDiagnostics.ts`, удобен, чтобы свериться, какие поля вообще существуют.
