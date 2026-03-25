# Как убрать дублирование кода между фронтом и сервером

## Что сейчас дублируется

| Файл | Фронт | Сервер |
|---|---|---|
| `BaseEffect` | `src/visualizer/BaseEffect.ts` | `server/src/render/effects/BaseEffect.ts` |
| `SpectrumBars` | `src/visualizer/effects/SpectrumBars.ts` | `server/src/render/effects/SpectrumBars.ts` |
| `Waveform` | `src/visualizer/effects/Waveform.ts` | `server/src/render/effects/Waveform.ts` |
| `CircularSpectrum` | `src/visualizer/effects/CircularSpectrum.ts` | `server/src/render/effects/CircularSpectrum.ts` |
| `AudioData` интерфейс | `src/audio/types.ts` | `server/src/render/analyzer.ts` |

## Почему сейчас так

Единственная причина дублирования — тип `Ctx2D`:

```ts
// фронт
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// сервер
export type Ctx2D = SKRSContext2D;  // из @napi-rs/canvas
```

TypeScript не знает, что эти контексты совместимы по методам. Из этого вытекает: если сделать `Ctx2D` структурным интерфейсом (duck typing), описывающим только методы, которые реально используют эффекты, оба контекста удовлетворят ему автоматически — без `implements`, без монорепо.

---

## Решение: `shared/` директория + структурный `Ctx2D`

### Шаг 1 — Создать `shared/canvas.ts`

Перечислить только методы, которые реально вызываются в эффектах:

```ts
// shared/canvas.ts
export interface Ctx2D {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  closePath(): void;
  stroke(): void;
  fill(): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  fillStyle: string | CanvasGradient;
  strokeStyle: string | CanvasGradient;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  globalCompositeOperation: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  font: string;
}
```

`CanvasRenderingContext2D`, `OffscreenCanvasRenderingContext2D` и `SKRSContext2D` все удовлетворяют этому интерфейсу структурно — TypeScript это проверит без единого `implements`.

### Шаг 2 — Создать `shared/audioData.ts`

```ts
// shared/audioData.ts
export interface AudioData {
  frequencies: Float32Array;
  waveform: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  isBeat: boolean;
  bpm: number;
}
```

### Шаг 3 — Перенести эффекты в `shared/effects/`

```
shared/
  canvas.ts
  audioData.ts
  effects/
    BaseEffect.ts
    SpectrumBars.ts
    Waveform.ts
    CircularSpectrum.ts
```

`BaseEffect.ts` теперь импортирует из самого `shared/`:

```ts
// shared/effects/BaseEffect.ts
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export abstract class BaseEffect {
  abstract readonly name: string;
  abstract draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[]): void;
}
```

### Шаг 4 — Обновить tsconfig фронта

```json
// tsconfig.json (корень)
{
  "compilerOptions": {
    "paths": { "@shared/*": ["./shared/*"] }
  },
  "include": ["src", "shared", "vite.config.ts"]
}
```

И добавить alias в `vite.config.ts`:

```ts
import path from 'path';

export default defineConfig({
  resolve: {
    alias: { '@shared': path.resolve(__dirname, 'shared') },
  },
  // ...
});
```

### Шаг 5 — Обновить tsconfig сервера

Проблема: сервер имеет `"rootDir": "src"`, а `shared/` находится выше. Нужно расширить rootDir:

```json
// server/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist",
    "rootDir": "..",          // было "src" — теперь корень проекта
    "paths": { "@shared/*": ["../shared/*"] },
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src", "../shared"]
}
```

> **Важно:** после смены `rootDir` структура `dist/` изменится:
> - было: `server/dist/index.js`
> - стало: `server/dist/src/index.js`
>
> Нужно обновить `package.json` сервера:
> ```json
> "start": "node dist/src/index.js"
> ```

### Шаг 6 — Обновить импорты

**В серверных файлах** заменить:
```ts
// было
import { SpectrumBars } from './effects/SpectrumBars.js';
import type { AudioData } from './analyzer.js';

// стало
import { SpectrumBars } from '@shared/effects/SpectrumBars.js';
import type { AudioData } from '@shared/audioData.js';
```

**В файлах фронта** аналогично:
```ts
// было
import { SpectrumBars } from './effects/SpectrumBars.js';
import type { AudioData } from '../audio/types.js';

// стало
import { SpectrumBars } from '@shared/effects/SpectrumBars.js';
import type { AudioData } from '@shared/audioData.js';
```

Интерфейс `AudioData` в `src/audio/types.ts` и `server/src/render/analyzer.ts` не удаляется полностью — они могут реэкспортировать из `@shared`:
```ts
export type { AudioData } from '@shared/audioData.js';
```
Это сохраняет обратную совместимость остальных импортов.

### Шаг 7 — Проверка tsx (сервер в dev-режиме)

`tsx` по умолчанию не резолвит `paths` из tsconfig. Нужно либо:

**Вариант A** — использовать `--tsconfig` флаг и включить `tsconfig-paths`:
```json
// server/package.json
"dev": "tsx --tsconfig tsconfig.json watch src/index.ts"
```
`tsx` v4+ поддерживает paths нативно.

**Вариант B** — использовать относительные импорты для shared вместо алиасов:
```ts
import { SpectrumBars } from '../../shared/effects/SpectrumBars.js';
```
Менее красиво, но работает без настройки.

---

## Альтернатива: npm workspaces (правильный путь для большого проекта)

Если проект будет расти, стоит сделать полноценный монорепо:

```
musiclights/
  package.json          ← workspace root
  packages/
    shared/
      package.json      ← { "name": "@musiclights/shared" }
      src/
        effects/...
        audioData.ts
        canvas.ts
  src/                  ← фронт
  server/               ← бэк
```

Root `package.json`:
```json
{
  "workspaces": ["packages/*", "server"]
}
```

Тогда и фронт, и сервер просто делают:
```ts
import { SpectrumBars } from '@musiclights/shared/effects/SpectrumBars.js';
```

npm workspaces создают симлинк `node_modules/@musiclights/shared` — никакого копирования файлов. Но требует реструктуризации `package.json` и скриптов сборки.

---

## Итог: что выбрать

| | `shared/` + paths | npm workspaces |
|---|---|---|
| Изменений в build | минимум | заметно |
| Масштабируемость | средняя | высокая |
| Подходит сейчас | **да** | если планируется рост |

Для текущего размера проекта — `shared/` + paths достаточно.
