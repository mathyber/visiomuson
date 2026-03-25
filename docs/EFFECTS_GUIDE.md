# Гайд по добавлению эффектов (актуально)

В проекте эффекты реализуются **один раз** в `shared/` и используются во всех контекстах:
- Live preview (main thread): `src/visualizer/VisualizerEngine.ts`
- Локальная запись (Web Worker): `src/visualizer/VisualizerWorker.ts` и `src/offline/OfflineRenderWorker.ts`
- Серверный экспорт видео: `server/src/render/renderer.ts`

Ключевое отличие от старой схемы: **нет файлов‑прокладок** в `src/visualizer/effects/*` и `server/src/render/effects/*`.

---

## Сценарий A: новый визуальный эффект (слой `layerType: 'effect'`)

### 1) Реализация эффекта в `shared/`

Создай файл `shared/effects/MyEffect.ts`:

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

Важно про `Ctx2D`:
- он описан как **структурный интерфейс** в `shared/canvas.ts`
- поэтому `CanvasRenderingContext2D`, `OffscreenCanvasRenderingContext2D`, `SKRSContext2D` (napi-rs) совместимы “по форме”

---

### 2) Зарегистрируй эффект в общем registry

Открой `shared/effects/registry.ts` и добавь:
- новый литерал в `EffectName`
- импорт класса эффекта
- запись в `effectInstances`
- (опционально) запись в `effectNames` (если используете список где-то в UI/конфиге)

Пример (фрагмент):

```ts
import { MyEffect } from './MyEffect.js';

export type EffectName =
  | 'spectrum'
  | 'waveform'
  | 'circular'
  | 'neongrid'
  | 'hypnovortex'
  | 'myeffect';

export const effectInstances: Record<EffectName, BaseEffect> = {
  // ...
  myeffect: new MyEffect(),
};
```

---

### 3) Обнови серверную валидацию входящих настроек (КРИТИЧНО)

`server/src/render/routes.ts` **нормализует** поле `layer.effect` в `parseSettings()`.
Если не обновить список допустимых эффектов, сервер будет молча падать обратно на `'spectrum'`.

Найди `EFFECT_NAMES` и добавь новый ключ:

```ts
const EFFECT_NAMES = ['spectrum', 'waveform', 'circular', 'neongrid', 'hypnovortex', 'myeffect'] as const;
```

---

### 4) Обнови `/api/config`, чтобы фронт видел новый эффект

Сейчас список эффектов отдается в `server/src/index.ts` в `GET /api/config`.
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
[ ] shared/effects/registry.ts                 — EffectName + effectInstances (+ effectNames)
[ ] server/src/render/routes.ts                — EFFECT_NAMES (normalizeEffect)
[ ] server/src/index.ts                        — /api/config.effects
[ ] src/components/Sidebar.tsx                 — UI список эффектов/превью
[ ] src/i18n/index.tsx                         — переводы (если нужно)
```

---

## Сценарий B: новый тип слоя (`layerType`)

Если добавляешь новый `layerType` (не просто эффект), то это отдельная ветка рендера.
Минимально нужно помнить ловушку:

### `server/src/render/routes.ts` — “место, где поля пропадают”

`parseSettings()` **вручную** пересобирает слой. Любое поле, которое не перечислено в соответствующей ветке (`image` / `text` / effect), будет **молча отброшено** и не попадет в серверный рендер.

Дальше нужно синхронно поддержать ветку рендера в:
- `src/visualizer/VisualizerEngine.ts`
- `src/visualizer/VisualizerWorker.ts`
- `src/offline/OfflineRenderWorker.ts` (если требуется)
- `server/src/render/renderer.ts`
- UI + i18n

