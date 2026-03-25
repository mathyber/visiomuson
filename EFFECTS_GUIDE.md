# Гайд по добавлению новых эффектов в MusicLights

## Два разных сценария

**Сценарий A: Новый визуальный эффект** — новая анимация в рамках существующего типа слоя `'effect'` (как "spectrum", "waveform", "circular"). Это самый частый случай.

**Сценарий B: Новый тип слоя** — совершенно новая категория слоёв (как `'image'` или `'text'`). Это сложнее, требует изменений в 8 местах.

---

## Сценарий A: Новый визуальный эффект

### Шаг 1 — Создать класс эффекта

Создай файл в `src/visualizer/effects/`, например `MyEffect.ts`:

```typescript
import type { AudioData } from '../../audio/types.js';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class MyEffect {
  readonly name = 'myeffect';

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    // Пример: рисуем круги на каждый бит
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

**Важно:** на сервере используется `SKRSContext2D` из `@napi-rs/canvas` — он совместим с Canvas API, но **не наследует** от `CanvasRenderingContext2D`. Поэтому сигнатура `draw` принимает `Ctx2D`, а для сервера класс импортируется напрямую без общего базового типа.

---

### Шаг 2 — Зарегистрировать в трёх рендерах

Это **главная боль** — эффект нужно добавить в три файла, иначе он будет работать только в части контекстов.

**`src/visualizer/VisualizerEngine.ts`** (live preview):
```typescript
import { MyEffect } from './effects/MyEffect.js';
// В словаре EFFECTS:
const EFFECTS = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
  myeffect: new MyEffect(),   // ← добавить
};
```

**`src/visualizer/VisualizerWorker.ts`** (локальная запись):
```typescript
import { MyEffect } from './effects/MyEffect.js';
// В словаре EFFECTS — та же строка
```

**`server/src/render/renderer.ts`** (серверный экспорт):
```typescript
import { MyEffect } from '../../visualizer/effects/MyEffect.js'; // путь от сервера
// В словаре EFFECTS — та же строка
```

> На сервере класс используется с `SKRSContext2D`. TypeScript может ругаться на несовпадение типа — сделай `as unknown as Ctx2D` при вызове либо расширь union в `draw()`.

---

### Шаг 3 — Добавить в UI

**`src/components/Sidebar.tsx`** — найди блок с dropdown эффектов и добавь опцию:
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
[ ] src/visualizer/effects/MyEffect.ts       — создать класс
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
  // ... существующие поля ...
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

`parseSettings()` вручную реконструирует каждый слой. Любое поле, не упомянутое здесь, **молча отбрасывается** и никогда не доходит до рендерера. Добавь блок:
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

Рисуй как будто canvas чистый, трансформации не нужно применять вручную.

---

## Почему сервер — отдельный файл, а не shared

Сервер использует `@napi-rs/canvas` (`SKRSContext2D`) — C++ биндинги к Skia. Он **не наследует** от браузерного `CanvasRenderingContext2D`, поэтому общий базовый тип невозможен. Но API практически идентичный — `fillRect`, `arc`, `beginPath`, `fillStyle` и т.д. работают так же. Единственный нюанс: некоторые CSS-специфичные методы могут отсутствовать или вести себя иначе, проверяй в документации `@napi-rs/canvas`.
