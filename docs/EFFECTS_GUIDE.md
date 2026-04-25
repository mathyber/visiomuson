# Гайд по добавлению эффектов (актуально)

В проекте эффекты реализуются **один раз** в `shared/` и используются во всех контекстах:
- Live preview (main thread): `frontend/src/visualizer/VisualizerEngine.ts`
- Локальная запись (Web Worker): `frontend/src/visualizer/VisualizerWorker.ts` и `frontend/src/offline/OfflineRenderWorker.ts`
- Серверный экспорт видео: `backend/src/render/renderer.ts`

Ключевое отличие от старой схемы: **нет файлов‑прокладок** в `frontend/src/visualizer/effects/*` и `backend/src/render/effects/*`.

---

## Справочник AudioData

Каждый кадр `draw()` получает объект `AudioData`. Ниже — полный список полей, их смысл и типичные паттерны использования.

```ts
interface AudioData {
  // ── Сырые данные ────────────────────────────────────────────
  frequencies: Float32Array;  // Нормализованный FFT-спектр, 0-1 по бинам
  octaveBands: Float32Array;  // 30 полос 1/3 октавы, 20 Hz - 20 kHz
  waveform:    Float32Array;  // Сырые сэмплы временно́й области (-1..1)

  // ── Широкие полосы (0-1) ─────────────────────────────────────
  bass:   number;   // 0-250 Hz
  mid:    number;   // 250-4000 Hz
  treble: number;   // 4000+ Hz

  // ── Узкие полосы (0-1) ───────────────────────────────────────
  subBass:  number;  // 20-60 Hz   — удар кик-барабана
  presence: number;  // 2-5 kHz    — вокал, атака гитары
  air:      number;  // 10 kHz+    — тарелки, "воздух"

  // ── Спектральные дескрипторы (0-1) ──────────────────────────
  spectralCentroid: number;
  // Центр тяжести спектра. 0 = весь звук в басах, 1 = весь звук в ВЧ.
  // Практика: менять цвет/оттенок фона под тембр трека.

  spectralFlux: number;
  // Насколько резко изменился спектр за кадр. 0 = тишина/монотон, ~1 = острая атака.
  // Реагирует на любые транзиенты: снэр, хэт, акцент. Не только на кик.
  // Практика: вспышка рамки/краёв экрана на каждый удар.

  // ── Динамика громкости ───────────────────────────────────────
  energy:        number;  // RMS текущего кадра (быстрый, «дёрганый»)
  energySmoothed: number; // IIR-сглаженный RMS (~200 мс постоянная времени)
  // Практика: energySmoothed — для плавного масштабирования орба/фона;
  //           energy — для моментальных вспышек.

  // ── Бит и ритм ───────────────────────────────────────────────
  isBeat:  boolean; // true ровно один кадр при обнаружении бита
  bpm:     number;  // Оценённый BPM (0 до первых битов)

  beatStrength: number;
  // 0-1. Нормированная «сила» последнего зафиксированного бита.
  // Хранится до следующего бита (не обнуляется между битами).
  // Практика: beatStrength * Math.exp(-timeSinceLastBeat / τ)
  //           даёт затухающую вспышку с правильной яркостью.

  timeSinceLastBeat: number;
  // Миллисекунды с момента последнего бита.
  // Практика: экспоненциальный decay — e^(-t/τ), τ ≈ 150-300 мс.

  beatPhase: number;
  // 0-1. Позиция внутри текущего битового цикла (сбрасывается в 0 на каждом бите).
  // Требует установленного BPM (0 при bpm=0).
  // Практика: плавная анимация синхронная темпу — дуги, маятники, пульсация.

  // ── Расширенные диагностические поля ─────────────────────────────────────
  onsetStrength: number;
  // 0-1 сила спектрального онсета (транзиент). Полезно для вспышек/акцентов.

  kick: number;
  // 0-1 энергия в кик-диапазоне (40–120 Hz).

  snare: number;
  // 0-1 энергия в "снейр"-диапазоне (~180–2500 Hz).

  hat: number;
  // 0-1 энергия в "хэт"-диапазоне (~6–12 kHz).

  beatConfidence: number;
  // 0-1 уверенность в детекции бита (сила бита + стабильность темпа).

  tempoStability: number;
  // 0-1 стабильность темпа по недавним интервалам между битами.

  transientRate: number;
  // 0-1 плотность транзиентов в последнюю секунду.

  pitchHz: number;
  // Оценка фундаментальной частоты (0 если не определена).

  pitchClass: number;
  // 0-11 (C..B), -1 если не определено.

  pitchConfidence: number;
  // 0-1 уверенность в pitch (пик автокорреляции).

  tonalRatio: number;
  // 0-1 "тональность" (1=более тональный сигнал).

  noiseRatio: number;
  // 0-1 "шумность" (1=плоский спектр, шум).

  spectralRolloff: number;
  // 0-1 позиция rolloff (85% энергии спектра).

  spectralRolloffHz: number;
  // rolloff в Гц.

  spectralFlatness: number;
  // 0-1 спектральная "плоскость" (1=шум).

  spectralSpread: number;
  // 0-1 ширина спектра (дисперсия).

  spectralSkewness: number;
  // асимметрия спектра (положительное = ВЧ хвост).

  spectralKurtosis: number;
  // "пиковость" спектра.

  crestFactor: number;
  // пик / RMS.

  loudnessDb: number;
  // RMS в dBFS.

  dynamicRangeDb: number;
  // crestFactor в dB.

  energySlope: number;
  // изменение сглаженной энергии между кадрами.

  novelty: number;
  // 0-1 намёк на смену секции (flux + рост энергии).

  feltImpact: number;
  // 0-1 "ощущаемый удар" (перкуссивный импульс низа/атаки).
  // Считается адаптивно и подходит для эффектов, где важен момент удара,
  // а не стабильность темпа.
}
```

### Какой спектр использовать

- `octaveBands` — основной спектр для новых музыкальных визуализаций. Он уже сгруппирован в 1/3-октавные полосы, поэтому лучше подходит для столбцов, радиальных спектров и halo-форм.
- `frequencies` — низкоуровневый FFT-массив по bin-ам. Его стоит брать только там, где нужна максимально сырая геометрия или нестандартная спектральная обработка.
- `sensitivity` и `smoothing` применяются к обоим спектральным массивам на уровне общего preprocessing, до логики эффекта.
- Общие спектральные настройки больше не должны жить в `effectParams` или `spectrumParams` под именами вроде `spectrumFloorCut` / `spectrumPower`. Они применяются выше `draw()` / `tick()` как общий preprocessing и влияют и на `frequencies`, и на `octaveBands`.

## Эффект И Спектр

В проекте теперь нужно различать две сущности:

- `layerType: 'spectrum'` — слой, где основным визуальным объектом является сама частотная форма музыки.
- `layerType: 'effect'` — слой, где основным визуальным объектом является самостоятельный образ, сцена или мотив, а аудио только управляет им.

Граница проводится не по тому, использует ли слой `octaveBands`, а по тому, что пользователь воспринимает как главное.

`Spectrum layer`:
- отвечает на вопрос "как показать распределение энергии по частотам";
- теряет смысл, если убрать спектральную геометрию;
- примеры: `bars`, `circular`.

`Effect layer`:
- отвечает на вопрос "какую аудио-реактивную графику рисовать";
- может использовать `octaveBands`, `frequencies`, `feltImpact`, `energy`, но спектр там вторичен;
- примеры: `heartpulse`, `pulsehalo`, `fire`, `colorsmoke`, `hypnovortex`.

Практическое правило:

- если пользователь выбирает "стиль спектра", это `spectrum`;
- если пользователь выбирает "визуальный образ", это `effect`.

`Heart Pulse` — это `effect`, а не `spectrum`: ключевая особенность там биение сердца и образ сердца, а не способ показать частотное распределение музыки.

## Общие Спектральные Настройки

Общие параметры вида:

- `spectrumFloorCut`
- `spectrumPower`
- другие общие кривые/маски спектра

не должны жить как обычные "параметры эффекта" для каждого спектрального renderer-а отдельно.

Правильная модель:

- у `layerType: 'spectrum'` есть отдельный блок общих спектральных настроек;
- style-specific параметры живут отдельно и относятся только к конкретному renderer-у.

Иными словами:

- общие спектральные настройки — это не `effectParams`;
- это отдельный общий слой настройки спектра, общий для `bars`, `circular` и других spectrum-style renderer-ов.

Рекомендуемая структура:

```ts
interface SpectrumLayer {
  layerType: 'spectrum';
  spectrumStyle: 'bars' | 'circular';
  spectrumCommon?: {
    floorCut?: number;
    power?: number;
  };
  spectrumParams?: Record<string, unknown>;
}
```

Где:

- `spectrumCommon` — общие параметры спектра;
- `spectrumParams` — параметры конкретного style renderer-а.

Примеры:

- `floorCut`, `power` — в `spectrumCommon`;
- `barDensity`, `cornerRadius`, `mirrorBars`, `rotate` — в `spectrumParams`.

## Спектральные Настройки В Effect Layer

Некоторые `effect`-слои тоже используют спектр внутри себя, но спектр там вторичен. Для таких эффектов всё равно полезно давать доступ к общей спектральной обработке.

Пример: `Heart Pulse` может использовать общий `floorCut` или `power` для спектральных лучей, но сам слой остаётся `effect`.

Для этого имеет смысл в definition добавить явный флаг, который говорит UI и runtime, что эффект поддерживает общие спектральные настройки:

```ts
type EffectDefinition = {
  // ...
  usesSpectrum?: true;
};
```

Смысл флага:

- если `usesSpectrum` не задан, у эффекта нет блока общих spectrum controls;
- если `usesSpectrum: true`, UI может показать отдельный блок общих спектральных настроек поверх обычных `effectParams`.

Важно:

- это не превращает effect в spectrum;
- это только подключает общий preprocessing спектра к эффекту, который внутри себя использует спектральные данные.

Рекомендуемая модель для effect layer:

```ts
interface EffectLayer {
  layerType: 'effect';
  effect: EffectName;
  effectSpectrumCommon?: {
    floorCut?: number;
    power?: number;
  };
  effectParams?: Record<string, unknown>;
}
```

Где:

- `effectSpectrumCommon` включается только для эффектов с `usesSpectrum: true`;
- `effectParams` остаются только для частных параметров самого эффекта.

Это даёт чистую границу:

- общий spectrum preprocessing настраивается единообразно;
- renderer-specific параметры не смешиваются с ним;
- `Heart Pulse` и подобные эффекты не надо переводить в `spectrum` только ради доступа к `floorCut`.

## Актуальная Реализация

Ниже описано не "как было бы неплохо", а как это должно быть устроено в текущем коде проекта.

### Поля слоя

Для `spectrum`-слоя:

```ts
type SpectrumLayer = {
  layerType: 'spectrum';
  spectrumStyle: SpectrumStyle;
  spectrumCommon?: {
    floorCut?: number;
    power?: number;
  };
  spectrumParams?: Record<string, unknown>;
};
```

Для `effect`-слоя:

```ts
type EffectLayer = {
  layerType: 'effect';
  effect: EffectName;
  effectSpectrumCommon?: {
    floorCut?: number;
    power?: number;
  };
  effectParams?: Record<string, unknown>;
};
```

### Где живут общие спектральные настройки

- базовый тип и schema: `shared/spectrum/common.ts`
- общий preprocessing: `shared/renderUtils.ts` через `applySpectrumCommonSettings(...)`
- spectrum-layer defaults: `shared/spectrum/registry.ts`
- effect-layer defaults для спектральных эффектов: `shared/effects/registry.ts`

### Что делает preprocessing

Общий preprocessing спектра применяется до логики renderer-а / эффекта и должен включать:

- `floorCut`
- `power`

Renderer или effect не должны сами заново читать `spectrumFloorCut` / `spectrumPower` из своих `params`.

Если в коде нового эффекта или renderer-а появляются поля `spectrumFloorCut` или `spectrumPower` внутри `params`, это почти наверняка архитектурная ошибка.

### usesSpectrum

Если `effect` использует спектр как внутренний источник данных, но остаётся именно effect layer, в его definition нужно явно указать:

```ts
export const someEffectDefinition = {
  // ...
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.5,
    power: 2.2,
  },
  params: {
    // только effect-specific параметры
  },
};
```

`usesSpectrum: true` означает три вещи:

- UI показывает отдельный блок `effectSpectrumCommon`
- runtime применяет общий spectrum preprocessing до `draw()` / `tick()`
- `effectParams` содержат только специфичные параметры самого эффекта

### Текущие примеры

- `bars`, `circular` — `layerType: 'spectrum'`, используют `spectrumCommon`
- `heartpulse`, `pulsehalo` — `layerType: 'effect'`, используют `effectSpectrumCommon` и помечены `usesSpectrum: true`
- `waveform`, `fire`, `colorsmoke`, `hypnovortex` — обычные effect-слои без общего spectrum block, если они не используют спектр как основной внутренний источник

### Рецепты

**Затухающая вспышка после бита:**
```ts
const flash = data.beatStrength * Math.exp(-data.timeSinceLastBeat / 200);
ctx.fillStyle = `rgba(255,255,255,${flash * 0.5})`;
ctx.fillRect(0, 0, width, height);
```

**Дуга-часы по beatPhase:**
```ts
ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + data.beatPhase * Math.PI * 2);
```

**Цвет фона по тембру (spectralCentroid):**
```ts
const hue = 240 - data.spectralCentroid * 180; // синий (бас) → жёлтый (ВЧ)
ctx.fillStyle = `hsl(${hue}, 80%, ${5 + data.energySmoothed * 20}%)`;
```

**Вспышка рамки на транзиент (spectralFlux):**
```ts
if (data.spectralFlux > 0.08) {
  ctx.strokeStyle = `rgba(255,255,255,${data.spectralFlux})`;
  ctx.lineWidth = data.spectralFlux * 20;
  ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.stroke();
}
```

**Столбцы / кольцо по octaveBands:**
```ts
const spectrum = data.octaveBands;
for (let i = 0; i < spectrum.length; i++) {
  const value = spectrum[i] ?? 0;
  // value уже в диапазоне 0..1 и подходит для прямого маппинга в высоту/радиус
}
```

**Интерполяция octaveBands в произвольную точку кольца:**
```ts
function sampleSpectrum(spectrum: Float32Array, turn: number): number {
  const scaled = Math.max(0, Math.min(1, turn)) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}
```

**Пульс "по ощущаемому удару" (без BPM):**
```ts
// В классе:
// private prevImpact = 0;
// private pulse = 0;
const impact = data.feltImpact;
const rise = Math.max(0, impact - this.prevImpact);
this.prevImpact = impact;

if (impact > 0.58 && rise > 0.025) {
  this.pulse = 1; // trigger на фронте импульса
}
this.pulse *= 0.72; // короткий релиз

const scale = 1 + this.pulse * 0.55;
```

**Кольца от кика (subBass):**
```ts
// В классе: private prevSubBass = 0; private rings: Ring[] = [];
if (data.subBass > 0.25 && data.subBass > this.prevSubBass * 1.25) {
  this.rings.push({ phase: 0, strength: data.subBass });
}
this.prevSubBass = data.subBass;
```

> **Живой пример** всех полей — эффект `audiofields` (`shared/effects/AudioFieldsDemoEffect.ts`).
> Включите его в UI чтобы видеть числовые значения каждого поля в реальном времени.
>
> **Важно для `Heart Pulse`:** текущая реализация завязана на `feltImpact` и фронт импульса,
> а не на `bpm`/`beatPhase`. Это уменьшает промахи на треках с плавающим или слабо выраженным темпом.

---

## Stateful vs Stateless эффекты

Эффекты делятся на два типа:

**Stateless** — каждый кадр рисуется только из аудиоданных, никакого внутреннего состояния нет. Примеры: `SpectrumBars`, `Waveform`, `CircularSpectrum`, `NeonGridEffect`. Реализуй только `draw()`.

**Stateful** — хранят внутреннее состояние между кадрами (частицы, фазы, CA-сетки и т.п.). Примеры: `FireEffect`, `ColorSmokeEffect`, `HypnoVortex`, `TunnelRibbons`. При параллельном серверном рендере каждый worker стартует с чистым состоянием, что создаёт видимые швы на границах чанков. **Для stateful-эффектов обязательно реализовать `tick()`, `getState()`, `setState()`** — сервер использует их для пре-симуляции и синхронизации состояния между воркерами.

---

## Сценарий A: новый визуальный эффект (слой `layerType: 'effect'`)

Этот сценарий относится только к `effect`-слоям.
Если ты добавляешь именно частотную визуализацию, где главным объектом является спектральная форма, это уже не `effect`, а `spectrum` и для него нужен отдельный spectrum renderer.

Перед тем как писать код, выбери один из двух режимов:

- обычный `effect`: только `effectParams`
- спектральный `effect`: `usesSpectrum: true` + `effectSpectrumCommon` + `effectParams`

Добавить новый эффект теперь достаточно в **двух** местах: создать файл и добавить запись в реестр.

### 1) Реализация эффекта в `shared/`

Создай файл `shared/effects/MyEffect.ts`.

#### Если эффект stateless:

```ts
import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 40 + data.energy * 120, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const myEffectDefinition = {
    ctor: MyEffect,
    icon: '◉',
    label: { en: 'My Effect', ru: 'Мой эффект' },
    audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
    // stateful: true,  // ← раскомментировать если эффект stateful
} satisfies EffectDefinition;
```

#### Если эффект stateful (хранит состояние между кадрами):

Необходимо реализовать `tick()`, `getState()`, `setState()` в дополнение к `draw()`.

- **`tick()`** — обновляет внутреннее состояние **без рисования**. Вызывается сервером в главном потоке при пре-симуляции — не должен обращаться к canvas (нет canvas factory в этом контексте). Весь код обновления состояния нужно вынести сюда, а `draw()` должен вызывать тот же код, что и `tick()`.
- **`getState()`** — сериализует текущее состояние в `Record<string, unknown>` (plain-объект, без Uint8Array напрямую — используй `Array.from()`).
- **`setState()`** — восстанавливает состояние из снапшота. Вызывается в worker-потоке до и после warmup-кадров. Не должен перетирать данные, не связанные с состоянием (текстуры, канвасы).

```ts
import { BaseEffect, type EffectState } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

type Particle = { x: number; y: number; vx: number; vy: number };

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  private particles: Particle[] = [];
  private ready = false;

  private initParticles(width: number, height: number): void {
    this.particles = Array.from({ length: 20 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 2,
      vy: (Math.random() - 0.5) * 2,
    }));
    this.ready = true;
  }

  private updateParticles(data: AudioData, width: number, height: number): void {
    for (const p of this.particles) {
      p.x += p.vx * (1 + data.energy);
      p.y += p.vy * (1 + data.energy);
      if (p.x < 0 || p.x > width)  { p.x = Math.random() * width;  }
      if (p.y < 0 || p.y > height) { p.y = Math.random() * height; }
    }
  }

  // Обновление состояния без рисования — вызывается сервером при пре-симуляции.
  // НЕ использовать canvas здесь.
  tick(data: AudioData, width: number, height: number, _palette: string[]): void {
    if (!this.ready) this.initParticles(width, height);
    this.updateParticles(data, width, height);
  }

  getState(): EffectState {
    return {
      // Uint8Array и похожие нужно конвертировать в Array.from() для JSON-совместимости
      particles: this.particles.map(p => ({ ...p })),
    };
  }

  setState(state: EffectState): void {
    const incoming = state.particles as Particle[] | undefined;
    if (incoming && incoming.length > 0) {
      this.particles = incoming.map(p => ({ ...p }));
      this.ready = true;
      // Не трогаем текстуры/канвасы — они пересоздаются в draw() при первом вызове
    }
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    if (!this.ready) this.initParticles(width, height);
    this.updateParticles(data, width, height);

    ctx.fillStyle = palette[0] ?? '#ffffff';
    for (const p of this.particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10 + data.energy * 20, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
```

> **Ловушка setState + palette key**: если в `draw()` есть проверка вида `!this.initialized || palette !== lastKey`, она **перезапишет** частицы из `setState()`, потому что `lastKey` пустая в свежем воркере. Разделяй флаги для частиц и для текстур: `particlesReady` (сбрасывается только при `!ready`) и `texturesReady` (сбрасывается при смене палитры и в `setState()`). Смотри `ColorSmokeEffect.ts` как пример.

---

### 2) Зарегистрируй эффект в реестре — единственный обязательный шаг

Открой `shared/effects/registry.ts` и добавь одну запись в `EFFECT_REGISTRY`:

```ts
import { myEffectDefinition } from './MyEffect.js';

export const EFFECT_REGISTRY = reg({
  // ... существующие эффекты ...

  myeffect: myEffectDefinition,
});
```

Из этой записи автоматически выводится всё остальное:

| Что | Как |
|---|---|
| `EffectName` union type | `keyof typeof EFFECT_REGISTRY` |
| `effectInstances` | построен через `Object.fromEntries` |
| `createEffectInstance` | вызывает `entry.ctor` |
| Серверная валидация (`routes.ts`) | `effectNames` из реестра |
| `/api/config` список эффектов (`index.ts`) | `effectNames` из реестра |
| `STATEFUL_EFFECT_NAMES` для пре-симуляции (`worker.ts`) | `filter(n => entry.stateful)` |
| UI-список в пикере (`Sidebar.tsx` / `EffectPickerModal.tsx`) | `EFFECT_REGISTRY[n].icon` / `.label[lang]` |

---

### Итоговый чеклист для нового эффекта

```txt
[ ] shared/effects/MyEffect.ts          — реализация эффекта
[ ] shared/effects/registry.ts          — одна запись в EFFECT_REGISTRY (+ import)
```

Это всё. Никаких других файлов трогать не нужно.

---

### Если новый effect использует спектр

Тогда двух файлов уже недостаточно, потому что effect должен быть подключён к общему spectrum preprocessing.

Минимальный практический checklist:

```txt
[ ] shared/effects/MyEffect.ts          — реализация эффекта без чтения params.spectrumFloorCut / params.spectrumPower
[ ] shared/effects/registry.ts          — запись в EFFECT_REGISTRY + usesSpectrum: true + spectrumCommonDefaults
[ ] frontend/src/components/LayersSidebar.tsx
[ ] frontend/src/api/client.ts
[ ] frontend/src/visualizer/VisualizerEngine.ts
[ ] frontend/src/visualizer/VisualizerWorker.ts
[ ] frontend/src/offline/OfflineRenderWorker.ts
[ ] backend/src/render/types.ts
[ ] backend/src/render/routes.ts
[ ] backend/src/render/renderer.ts
[ ] backend/src/render/worker.ts
```

Что именно должно получиться:

- в `definition` есть `usesSpectrum: true`
- в `definition` есть `spectrumCommonDefaults`
- UI показывает блок `effectSpectrumCommon`
- runtime применяет `applySpectrumCommonSettings(...)` до `draw()` / `tick()`
- в `effectParams` остаются только effect-specific параметры

## Сценарий A+: специфичные настройки эффекта (`effectParams`)

Эффект может объявить собственные настраиваемые параметры, которые пользователь видит в Sidebar.
Настройки описываются один раз в `registry.ts` — UI, сериализация и передача во все контексты рендера
подхватываются автоматически.

### 1) Объяви `params` в записи реестра

```ts
myeffect: {
  ctor: MyEffect,
  icon: '◉',
  label: { en: 'My Effect', ru: 'Мой эффект' },
  audioBias: { bassBoost: 1.0, trebleBoost: 0.8, speed: 1.0 },
  params: {
    speed:    { type: 'number',  label: { en: 'Speed',    ru: 'Скорость'  }, default: 1.0, min: 0.1, max: 5.0, step: 0.1 },
    glow:     { type: 'boolean', label: { en: 'Glow',     ru: 'Свечение'  }, default: false },
    tint:     { type: 'color',   label: { en: 'Tint',     ru: 'Оттенок'   }, default: '#ffffff' },
    mode:     { type: 'select',  label: { en: 'Mode',     ru: 'Режим'     }, default: 'normal',
      options: [
        { value: 'normal', label: { en: 'Normal', ru: 'Обычный'  } },
        { value: 'soft',   label: { en: 'Soft',   ru: 'Мягкий'   } },
      ],
    },
  },
},
```

Поддерживаемые типы `ParamDef`:

| `type`    | Поля                                          | Контрол в UI        |
|-----------|-----------------------------------------------|---------------------|
| `number`  | `default`, `min`, `max`, `step?`              | Слайдер             |
| `boolean` | `default`                                     | Тоггл               |
| `color`   | `default` (hex)                               | Color picker        |
| `select`  | `default`, `options: { value, label }[]`      | Выпадающий список   |

### 2) Используй `params` в `draw()`

Импортируй `EffectParams` из `BaseEffect` и добавь его последним аргументом:

```ts
import { BaseEffect, type EffectParams } from './BaseEffect.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},   // ← всегда с дефолтом {}
  ): void {
    const speed = typeof params.speed   === 'number'  ? params.speed   : 1.0;
    const glow  = typeof params.glow    === 'boolean' ? params.glow    : false;
    const tint  = typeof params.tint    === 'string'  ? params.tint    : '#ffffff';
    const mode  = typeof params.mode    === 'string'  ? params.mode    : 'normal';

    // ... используй speed, glow, tint, mode в рендере
  }
}
```

> **Почему ручные проверки типов, а не просто `params.speed as number`?**
> `params` — `Record<string, unknown>`, TypeScript не знает типы на этапе компиляции.
> Явная проверка защищает от испорченных данных в сохранённых проектах.

### Что происходит автоматически

- `getEffectDefaults(name)` собирает дефолты из схемы и merge-ит с `layer.effectParams` перед каждым вызовом `draw()` во всех трёх контекстах (Engine, Worker, renderer).
- `EffectParamsPanel` в Sidebar читает схему и рендерит нужные контролы — слайдеры, тогглы, color picker, select.
- `layer.effectParams` сериализуется в проект и проходит через `parseSettings()` на сервере без потерь.
- Если у эффекта нет `params` в реестре, панель настроек не показывается.

### Чеклист для новых параметров эффекта

```txt
[ ] shared/effects/registry.ts    — добавить params в запись эффекта
[ ] shared/effects/MyEffect.ts    — читать params в draw() с явной проверкой типа и дефолтом
```

Больше ничего. Никаких 6-файловых чеклистов.

## Сценарий S: новый spectrum renderer (слой `layerType: 'spectrum'`)

Если добавляешь новый способ отрисовки спектра, его не нужно оформлять как `effect`.

Он должен:

- жить в spectrum registry;
- получать уже подготовленные спектральные данные;
- использовать общие spectrum controls, а не дублировать их в style-specific params.

Практическое правило:

- новый renderer для `bars`, `circular`, `arc`, `radial-lines` — это `spectrum`;
- новый renderer для `heartpulse`, `fire`, `smoke`, `orbital` — это `effect`.

Для spectrum renderer-а параметры делятся на два класса:

- общие spectrum controls: `floorCut`, `power` и другие общие трансформации спектра;
- style-specific params: только то, что относится к конкретной геометрии renderer-а.

Не надо повторять `spectrumFloorCut` и `spectrumPower` в каждом spectrum-style definition отдельно, если они концептуально одинаковы для всех спектров.

Минимальный практический checklist:

```txt
[ ] shared/spectrum/MySpectrum.ts
[ ] shared/spectrum/registry.ts
[ ] frontend/src/components/LayersSidebar.tsx
[ ] frontend/src/api/client.ts
[ ] frontend/src/visualizer/VisualizerEngine.ts
[ ] frontend/src/visualizer/VisualizerWorker.ts
[ ] frontend/src/offline/OfflineRenderWorker.ts
[ ] backend/src/render/types.ts
[ ] backend/src/render/routes.ts
[ ] backend/src/render/renderer.ts
```

Что именно должно получиться:

- у слоя есть `spectrumCommon`
- style-specific параметры живут отдельно в `spectrumParams`
- `shared/spectrum/common.ts` остаётся единственным источником schema/default semantics для общих spectrum controls
- renderer не читает `params.spectrumFloorCut` / `params.spectrumPower`
- `renderSpectrum(...)` применяет общий preprocessing до вызова renderer-а

---

## Сценарий B: новый тип слоя (`layerType`)

Если добавляешь новый `layerType` (не просто эффект), то это отдельная ветка рендера.
Минимально нужно помнить ловушку:

### `backend/src/render/routes.ts` — "место, где поля пропадают"

`parseSettings()` **вручную** пересобирает слой. Любое поле, которое не перечислено в соответствующей ветке (`image` / `text` / `shape` / effect), будет **молча отброшено** и не попадет в серверный рендер.

Дальше нужно синхронно поддержать ветку рендера в:
- `frontend/src/visualizer/VisualizerEngine.ts`
- `frontend/src/visualizer/VisualizerWorker.ts`
- `frontend/src/offline/OfflineRenderWorker.ts` (если требуется)
- `backend/src/render/renderer.ts`
- UI + i18n
