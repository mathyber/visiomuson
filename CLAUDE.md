# Visiomuson вЂ” Notes for Claude

## CRITICAL: Adding new Layer fields

Every time a new field is added to the `Layer` interface, it must be wired up in **5 places**.
Missing any one of them silently drops the field вЂ” the feature appears to work in the UI but
has no effect in the server-rendered video.

### The 5 places (in order)

1. **`frontend/src/api/client.ts`** вЂ” `Layer` interface (frontend source of truth)
   (and the `'image'` block if the field applies to images too).
   **This is where fields get silently dropped.** The function explicitly constructs each layer
   object вЂ” any field not listed here never reaches the renderer.
4. **`frontend/src/visualizer/VisualizerEngine.ts`** вЂ” `drawText()` / render loop (live preview, main thread)
5. **`frontend/src/visualizer/VisualizerWorker.ts`** вЂ” `drawText()` / render loop (local recording worker)
7. **`frontend/src/offline/OfflineRenderWorker.ts`** вЂ” `renderScene()` / render loop (local WebCodecs export)

> Yes, that's 7 items. Steps 4вЂ“7 are the four render contexts that must all be kept in sync.

### Checklist pattern

When adding a field like `fontStyle`:

```
[ ] frontend/src/api/client.ts             вЂ” add to Layer interface
[ ] frontend/src/visualizer/VisualizerEngine.ts      вЂ” use in drawText / render
[ ] frontend/src/visualizer/VisualizerWorker.ts      вЂ” use in drawText / render
[ ] frontend/src/offline/OfflineRenderWorker.ts      вЂ” use in renderScene / render loop
[ ] frontend/src/components/Sidebar.tsx    вЂ” UI controls (if user-facing)
[ ] frontend/src/i18n/index.tsx            вЂ” translation keys EN + RU (if user-facing)
```

### Why `routes.ts` is the trap

`parseSettings()` is a manual validation/sanitization layer. It does NOT spread the incoming
object вЂ” it reconstructs each layer field by field. Any field that is not explicitly handled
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

All three rendering paths must stay in sync. If a feature works in live preview but not in
the exported video, the culprit is almost always either `routes.ts` (field stripped) or
`renderer.ts` (field not used).


**Full pipeline doc:** `docs/RENDER_PIPELINE.md`

### Segmented render (worker.ts)

(no audio) via a dedicated ffmpeg process, then concatenates with `ffmpeg -f concat -c:v copy`
and muxes audio in one final pass. Temp files live in `os.tmpdir()/render_<jobId>/` and
are always cleaned up in the `finally` block.

`worker_threads` (frameWorkers) are created **once** per job and **reused** across segments.
Between segments, `clearCanvas` is sent to each worker to flush canvas trail state.
`clearCanvas` recreates canvas objects вЂ” it does NOT reload fonts or images.

### Backpressure semaphore

`MAX_INFLIGHT_FRAMES` (default 60) tokens cap the reorder buffer. `frameWorker.ts` sends
`requestToken` before rendering each real frame; `worker.ts` replies `tokenGranted` after
`acquireToken()` resolves; `releaseToken()` is called after each frame is written to ffmpeg stdin.
This prevents the reorder buffer from growing beyond `60 Г— frameSize` regardless of track length.

**If you add new message types to frameWorker.ts**, update the union in the outer
`parentPort!.on('message', ...)` handler, and add an early-return guard like the existing
`if (msg.type === 'tokenGranted') return` and `if (msg.type === 'clearCanvas') { ... return }` checks.

### Non-retriable error codes

```
RENDER_OOM | RENDER_KILLED | RENDER_IMAGE_NOT_FOUND
```
Any new error that is always-reproducible (not a transient network/IO glitch) should

### Preflight system

before DB insert) and client-side (in `ExportPanel.tsx` for instant UI feedback).

When adding a new preflight reason:
3. Add i18n keys (EN + RU) in `frontend/src/i18n/index.tsx`
4. Add a `case` in `serverPreflightText` switch in `frontend/src/components/ExportPanel.tsx`

### Dev mode вЂ” no render restrictions

`NODE_ENV !== 'production'`: no resolution, fps, duration, quality, or complexity limits.
`backend/src/config.ts` also uses permissive defaults in dev (7680Г—4320, 240 fps, 100 Mbps).
If you need to test production limits locally, set `NODE_ENV=production` in your `.env`.

## Font loading

- Frontend fonts: `FontFace` API в†’ `document.fonts.add()` (main thread) / `self.fonts.add()` (worker).
  Loaded lazily in `frontend/src/visualizer/fontLoader.ts` and `frontend/src/visualizer/VisualizerWorker.ts в†’ syncFonts()`.
  **Use `GlobalFonts.register`, NOT `GlobalFonts.registerFromData`** вЂ” the latter does not exist
- Google Fonts CSS returns multiple `@font-face` blocks (cyrillic-ext, cyrillic, latin-ext, latin).
  Always extract the `/* latin */` block using `parseWoff2Url()` to get the correct glyphs.
