# Гайд по добавлению эффектов (актуально)

В проекте эффекты реализуются **один раз** в `shared/` и используются во всех контекстах:
- Live preview (main thread): `src/visualizer/VisualizerEngine.ts`
- Локальная запись (Web Worker): `src/visualizer/VisualizerWorker.ts` и `src/offline/OfflineRenderWorker.ts`
- Серверный экспорт видео: `server/src/render/renderer.ts`

Ключевое отличие от старой схемы: **нет файлов‑прокладок** в `src/visualizer/effects/*` и `server/src/render/effects/*`.

---

## Stateful vs Stateless эффекты

Эффекты делятся на два типа:

**Stateless** — каждый кадр рисуется только из аудиоданных, никакого внутреннего состояния нет. Примеры: `SpectrumBars`, `Waveform`, `CircularSpectrum`, `NeonGridEffect`. Реализуй только `draw()`.

**Stateful** — хранят внутреннее состояние между кадрами (частицы, фазы, CA-сетки и т.п.). Примеры: `FireEffect`, `ColorSmokeEffect`, `HypnoVortex`, `TunnelRibbons`. При параллельном серверном рендере каждый worker стартует с чистым состоянием, что создаёт видимые швы на границах чанков. **Для stateful-эффектов обязательно реализовать `tick()`, `getState()`, `setState()`** — сервер использует их для пре-симуляции и синхронизации состояния между воркерами.

---

## Сценарий A: новый визуальный эффект (слой `layerType: 'effect'`)

### 1) Реализация эффекта в `shared/`

Создай файл `shared/effects/MyEffect.ts`.

#### Если эффект stateless:

```ts
import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void {
    ctx.fillStyle = palette[0] ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 40 + data.energy * 120, 0, Math.PI * 2);
    ctx.fill();
  }
}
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

### 2) Зарегистрируй эффект в общем registry

Открой `shared/effects/registry.ts` и добавь:
- новый литерал в `EffectName`
- импорт класса эффекта
- запись в `effectInstances` и `createEffectInstance`

```ts
import { MyEffect } from './MyEffect.js';

export type EffectName = 'spectrum' | /* ... */ | 'myeffect';

export const effectInstances: Record<EffectName, BaseEffect> = {
  // ...
  myeffect: new MyEffect(),
};

export function createEffectInstance(name: EffectName): BaseEffect {
  switch (name) {
    // ...
    case 'myeffect': return new MyEffect();
  }
}
```

Если эффект **stateful**, также добавь его в `STATEFUL_EFFECTS` в `server/src/render/worker.ts`:

```ts
const STATEFUL_EFFECTS = new Set<EffectName>([
  'fire', 'colorsmoke', 'hypnovortex', 'tunnelribbons',
  'myeffect', // <-- добавь сюда
]);
```

Без этого сервер не будет запускать пре-симуляцию для нового эффекта, и швы на границах чанков останутся.

---

### 3) Обнови серверную валидацию входящих настроек (КРИТИЧНО)

`server/src/render/routes.ts` **нормализует** поле `layer.effect` в `parseSettings()`.
Если не обновить список допустимых эффектов, сервер будет молча падать обратно на `'spectrum'`.

Найди `EFFECT_NAMES` и добавь новый ключ:

```ts
const EFFECT_NAMES = ['spectrum', 'waveform', 'circular', 'neongrid', 'hypnovortex', /* ... */ 'myeffect'] as const;
```

---

### 4) Обнови `/api/config`, чтобы фронт видел новый эффект

Список эффектов отдаётся в `server/src/index.ts` в `GET /api/config`.
Добавь новый ключ в `effects: [...]`.

---

### 5) Обнови UI (выбор эффекта + превью)

Эффекты в интерфейсе завязаны на `EffectName`. Основные точки:
- `src/components/Sidebar.tsx` — `effectLayerPreviewData` / список опций
- `src/i18n/index.tsx` — переводы (если используете)

Добавь новый пункт в `effectLayerPreviewData`:

```ts
myeffect: { label: 'myEffect', icon: '◉' },
```

---

### Итоговый чеклист для нового эффекта

```txt
[ ] shared/effects/MyEffect.ts                 — реализация эффекта
[ ] shared/effects/registry.ts                 — EffectName + effectInstances + createEffectInstance
[ ] server/src/render/worker.ts                — STATEFUL_EFFECTS (только если stateful)
[ ] server/src/render/routes.ts                — EFFECT_NAMES (normalizeEffect)
[ ] server/src/index.ts                        — /api/config.effects
[ ] src/components/Sidebar.tsx                 — UI список эффектов/превью
[ ] src/i18n/index.tsx                         — переводы (если нужно)
```

---

## Сценарий B: новый тип слоя (`layerType`)

Если добавляешь новый `layerType` (не просто эффект), то это отдельная ветка рендера.
Минимально нужно помнить ловушку:

### `server/src/render/routes.ts` — "место, где поля пропадают"

`parseSettings()` **вручную** пересобирает слой. Любое поле, которое не перечислено в соответствующей ветке (`image` / `text` / effect), будет **молча отброшено** и не попадет в серверный рендер.

Дальше нужно синхронно поддержать ветку рендера в:
- `src/visualizer/VisualizerEngine.ts`
- `src/visualizer/VisualizerWorker.ts`
- `src/offline/OfflineRenderWorker.ts` (если требуется)
- `server/src/render/renderer.ts`
- UI + i18n
