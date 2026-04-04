# MusicLights — Notes for Claude

## CRITICAL: Adding new Layer fields

Every time a new field is added to the `Layer` interface, it must be wired up in **5 places**.
Missing any one of them silently drops the field — the feature appears to work in the UI but
has no effect in the server-rendered video.

### The 5 places (in order)

1. **`frontend/src/api/client.ts`** — `Layer` interface (frontend source of truth)
2. **`backend/src/render/types.ts`** — server-side `Layer` interface (must mirror the frontend one)
3. **`backend/src/render/routes.ts`** — `parseSettings()` → the `if (l.layerType === 'text')` block
   (and the `'image'` block if the field applies to images too).
   **This is where fields get silently dropped.** The function explicitly constructs each layer
   object — any field not listed here never reaches the renderer.
4. **`frontend/src/visualizer/VisualizerEngine.ts`** — `drawText()` / render loop (live preview, main thread)
5. **`frontend/src/visualizer/VisualizerWorker.ts`** — `drawText()` / render loop (local recording worker)
6. **`backend/src/render/renderer.ts`** — `drawText()` / render loop (server-side video export)
7. **`frontend/src/offline/OfflineRenderWorker.ts`** — `renderScene()` / render loop (local WebCodecs export)

> Yes, that's 7 items. Steps 4–7 are the four render contexts that must all be kept in sync.

### Checklist pattern

When adding a field like `fontStyle`:

```
[ ] frontend/src/api/client.ts             — add to Layer interface
[ ] backend/src/render/types.ts            — add to Layer interface
[ ] backend/src/render/routes.ts           — add to parseSettings() text/image block with validation
[ ] frontend/src/visualizer/VisualizerEngine.ts      — use in drawText / render
[ ] frontend/src/visualizer/VisualizerWorker.ts      — use in drawText / render
[ ] backend/src/render/renderer.ts                   — use in drawText / render
[ ] frontend/src/offline/OfflineRenderWorker.ts      — use in renderScene / render loop
[ ] frontend/src/components/Sidebar.tsx    — UI controls (if user-facing)
[ ] frontend/src/i18n/index.tsx            — translation keys EN + RU (if user-facing)
```

### Why `routes.ts` is the trap

`parseSettings()` is a manual validation/sanitization layer. It does NOT spread the incoming
object — it reconstructs each layer field by field. Any field that is not explicitly handled
is thrown away before `runRenderJob()` ever sees it. No error, no warning, just silent loss.

When adding a new text field, find the `if (l.layerType === 'text') { return { ...base, ... } }`
block and add the field there with appropriate type-checking, e.g.:

```typescript
myNewFlag: typeof l.myNewFlag === 'boolean' ? l.myNewFlag : false,
myNewColor: typeof l.myNewColor === 'string' ? l.myNewColor : '#ffffff',
myNewNum:   typeof l.myNewNum === 'number' ? Math.max(0, l.myNewNum) : 0,
myNewEnum:  (['a', 'b', 'c'] as const).includes(l.myNewEnum as 'a') ? l.myNewEnum as 'a'|'b'|'c' : 'a',
```

## Architecture overview

| Context | File | Canvas API |
|---|---|---|
| Live preview | `frontend/src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` (RAF, main thread) |
| Local recording | `frontend/src/visualizer/VisualizerWorker.ts` | `OffscreenCanvasRenderingContext2D` (Web Worker) |
| Server video export | `backend/src/render/renderer.ts` | `SKRSContext2D` from `@napi-rs/canvas` |

All three rendering paths must stay in sync. If a feature works in live preview but not in
the exported video, the culprit is almost always either `routes.ts` (field stripped) or
`renderer.ts` (field not used).

## Font loading

- Frontend fonts: `FontFace` API → `document.fonts.add()` (main thread) / `self.fonts.add()` (worker).
  Loaded lazily in `frontend/src/visualizer/fontLoader.ts` and `frontend/src/visualizer/VisualizerWorker.ts → syncFonts()`.
- Server fonts: `GlobalFonts.register(Buffer, familyName)` from `@napi-rs/canvas`.
  **Use `GlobalFonts.register`, NOT `GlobalFonts.registerFromData`** — the latter does not exist
  in the installed version. Loaded in `backend/src/render/fonts.ts → preloadFonts()`.
- Google Fonts CSS returns multiple `@font-face` blocks (cyrillic-ext, cyrillic, latin-ext, latin).
  Always extract the `/* latin */` block using `parseWoff2Url()` to get the correct glyphs.
