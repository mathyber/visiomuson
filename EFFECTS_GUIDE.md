# Гайд по добавлению новых эффектов в MusicLights

## Два разных сценария

**Сценарий A: Новый визуальный эффект** — новая анимация в рамках существующего типа слоя `'effect'` (как "spectrum", "waveform", "circular"). Самый частый случай. Один файл реализации работает везде.

**Сценарий B: Новый тип слоя** — совершенно новая категория слоёв (как `'image'` или `'text'`). Сложнее, требует изменений в 8 местах.

---

## Сценарий A: Новый визуальный эффект

### Архитектура shared/

С версии, где появилась папка `shared/`, все эффекты живут в **одном** месте и работают во всех трёх контекстах рендеринга:

```
shared/effects/MyEffect.ts   ← единственная реализация
     ↓ ре-экспорт
src/visualizer/effects/MyEffect.ts       → VisualizerEngine (live preview)
src/visualizer/effects/MyEffect.ts       → VisualizerWorker (локальная запись)
server/src/render/effects/MyEffect.ts    → renderer.ts (серверный экспорт)
```

Тип `Ctx2D` определён в `shared/canvas.ts` как структурный интерфейс — все три canvas-контекста (`CanvasRenderingContext2D`, `OffscreenCanvasRenderingContext2D`, `SKRSContext2D`) автоматически ему удовлетворяют без `implements`.

---

### Шаг 1 — Создать класс в `shared/effects/`

Создай `shared/effects/MyEffect.ts`:

```typescript
import { BaseEffect } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export class MyEffect extends BaseEffect {
  readonly name = 'My Effect';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    // Пример: пульсирующий круг на каждый бит
    if (data.isBeat) {
      ctx.fillStyle = palette[0] ?? '#ffffff';
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, data.energy * 200, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
```

**Доступные данные в `AudioData`:**

| Поле | Тип | Описание |
|------|-----|----------|
| `frequencies` | `Float32Array` (1024) | Спектр частот, значения 0..1 |
| `waveform` | `Float32Array` | Форма волны, значения -1..1 |
| `bass` | `number` 0..1 | Энергия низких частот |
| `mid` | `number` 0..1 | Энергия средних частот |
| `treble` | `number` 0..1 | Энергия высоких частот |
| `energy` | `number` 0..1 | Общая громкость |
| `isBeat` | `boolean` | Обнаружен бит в этом кадре |
| `bpm` | `number` | Оценённый BPM |

**Canvas API:** `fillStyle` и `strokeStyle` типизированы как `unknown` — это специально, чтобы обойти несовместимость DOM-типов (`CanvasGradient | CanvasPattern`) и napi-rs. Присваивай строку или объект градиента напрямую:
```typescript
ctx.fillStyle = '#ff0000';           // OK
ctx.fillStyle = ctx.createLinearGradient(...); // OK
```

---

### Шаг 2 — Создать ре-экспорты

Два маленьких файла-прокси, которые просто перенаправляют из shared:

**`src/visualizer/effects/MyEffect.ts`:**
```typescript
export { MyEffect } from '@shared/effects/MyEffect.js';
```

**`server/src/render/effects/MyEffect.ts`:**
```typescript
export { MyEffect } from '@shared/effects/MyEffect.js';
```

---

### Шаг 3 — Зарегистрировать в трёх рендерах

Добавить импорт и запись в словарь `EFFECTS` в трёх файлах:

**`src/visualizer/VisualizerEngine.ts`** (live preview):
```typescript
import { MyEffect } from './effects/MyEffect.js';
// В словаре EFFECTS:
myeffect: new MyEffect(),
```

**`src/visualizer/VisualizerWorker.ts`** (локальная запись):
```typescript
import { MyEffect } from './effects/MyEffect.js';
// В словаре EFFECTS:
myeffect: new MyEffect(),
```

**`server/src/render/renderer.ts`** (серверный экспорт):
```typescript
import { MyEffect } from './effects/MyEffect.js';
// В словаре EFFECTS:
myeffect: new MyEffect(),
```

---

### Шаг 4 — Добавить в UI

**`src/components/Sidebar.tsx`** — найти dropdown с эффектами и добавить опцию:
```tsx
<option value="myeffect">My Effect</option>
```

**`src/i18n/index.tsx`** — если нужна локализация:
```typescript
// EN:
effectMyeffect: 'My Effect',
// RU:
effectMyeffect: 'Мой Эффект',
```

---

### Итог для Сценария A — чеклист

```
[ ] shared/effects/MyEffect.ts               — создать класс (наследовать BaseEffect)
[ ] src/visualizer/effects/MyEffect.ts       — ре-экспорт из @shared
[ ] server/src/render/effects/MyEffect.ts    — ре-экспорт из @shared
[ ] src/visualizer/VisualizerEngine.ts       — добавить в EFFECTS
[ ] src/visualizer/VisualizerWorker.ts       — добавить в EFFECTS
[ ] server/src/render/renderer.ts            — добавить в EFFECTS
[ ] src/components/Sidebar.tsx               — добавить <option>
[ ] src/i18n/index.tsx                       — перевод (необязательно)
```

---

## Сценарий B: Новый тип слоя

Например, добавляем `'particles'` — тип слоя с собственными настройками (`particleCount`, `speed` и т.д.).

### Все 8 мест

**1. `src/api/client.ts`** — расширить `Layer` интерфейс:
```typescript
export interface Layer {
  layerType?: 'effect' | 'image' | 'text' | 'particles'; // ← добавить
  // поля только для particles:
  particleCount?: number;
  particleSpeed?: number;
}
```

**2. `server/src/render/types.ts`** — зеркально:
```typescript
layerType?: 'effect' | 'image' | 'text' | 'particles';
particleCount?: number;
particleSpeed?: number;
```

**3. `server/src/render/routes.ts`** — **КРИТИЧНО**, это ловушка:

`parseSettings()` вручную реконструирует каждый слой. Любое поле, не упомянутое здесь, **молча отбрасывается** и никогда не доходит до рендерера. Добавить блок:
```typescript
if (l.layerType === 'particles') {
  return {
    ...base,
    layerType: 'particles' as const,
    particleCount: typeof l.particleCount === 'number'
      ? Math.max(1, Math.min(500, l.particleCount)) : 100,
    particleSpeed: typeof l.particleSpeed === 'number'
      ? Math.max(0, l.particleSpeed) : 1.0,
  };
}
```

**4. `src/visualizer/VisualizerEngine.ts`** — в цикле рендера добавить ветку:
```typescript
} else if (layer.layerType === 'particles') {
  drawParticles(ctx, audioData, width, height, layer);
}
```

**5. `src/visualizer/VisualizerWorker.ts`** — идентичная ветка.

**6. `server/src/render/renderer.ts`** — идентичная ветка.

**7. `src/components/Sidebar.tsx`** — добавить кнопку "Add Particles" и блок с UI-контролами для новых полей (по аналогии с блоками для `'text'` и `'image'`).

**8. `src/i18n/index.tsx`** — переводы для всех новых лейблов.

---

## Система координат и трансформации

`draw()` вызывается **после** применения трансформаций слоя. Контекст уже настроен:
- Origin (0,0) — верхний левый угол
- `width` × `height` — размер canvas
- Трансформация (поворот, масштаб, смещение) применена снаружи через `ctx.save()` / `ctx.restore()`

Рисуй как будто canvas чистый, трансформации не нужно применять вручную. Если эффект делает `ctx.save()` / `ctx.translate()` внутри (как `CircularSpectrum`), не забудь вызвать `ctx.restore()` перед выходом.

---

## Таблица трёх контекстов рендеринга

| Контекст | Файл | Canvas API |
|---|---|---|
| Live preview | `src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` |
| Локальная запись | `src/visualizer/VisualizerWorker.ts` | `OffscreenCanvasRenderingContext2D` |
| Серверный экспорт | `server/src/render/renderer.ts` | `SKRSContext2D` из `@napi-rs/canvas` |

Все три удовлетворяют интерфейсу `Ctx2D` из `shared/canvas.ts` структурно. Реализация эффекта в `shared/` работает во всех трёх без изменений.
