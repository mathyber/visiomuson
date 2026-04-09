# Visiomuson — Notes for Claude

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

## Server render pipeline: key architecture facts

**Full pipeline doc:** `docs/RENDER_PIPELINE.md`

### Segmented render (worker.ts)

The server render splits the track into 30-second segments, renders each to a temp MP4
(no audio) via a dedicated ffmpeg process, then concatenates with `ffmpeg -f concat -c:v copy`
and muxes audio in one final pass. Temp files live in `os.tmpdir()/render_<jobId>/` and
are always cleaned up in the `finally` block.

`worker_threads` (frameWorkers) are created **once** per job and **reused** across segments.
Between segments, `clearCanvas` is sent to each worker to flush canvas trail state.
`clearCanvas` recreates canvas objects — it does NOT reload fonts or images.

### Backpressure semaphore

`MAX_INFLIGHT_FRAMES` (default 60) tokens cap the reorder buffer. `frameWorker.ts` sends
`requestToken` before rendering each real frame; `worker.ts` replies `tokenGranted` after
`acquireToken()` resolves; `releaseToken()` is called after each frame is written to ffmpeg stdin.
This prevents the reorder buffer from growing beyond `60 × frameSize` regardless of track length.

**If you add new message types to frameWorker.ts**, update the union in the outer
`parentPort!.on('message', ...)` handler, and add an early-return guard like the existing
`if (msg.type === 'tokenGranted') return` and `if (msg.type === 'clearCanvas') { ... return }` checks.

### Non-retriable error codes

`workerService.ts` skips the retry queue for deterministic failures:
```
RENDER_OOM | RENDER_KILLED | RENDER_IMAGE_NOT_FOUND
```
Any new error that is always-reproducible (not a transient network/IO glitch) should
be added to `NON_RETRIABLE_CODES` in `workerService.ts`.

### Preflight system

`shared/renderPreflight.ts` — shared interface evaluated both server-side (in `routes.ts`
before DB insert) and client-side (in `ExportPanel.tsx` for instant UI feedback).

When adding a new preflight reason:
1. Add to `RenderPreflightReason` union in `shared/renderPreflight.ts`
2. Add the check to `evaluateServerRenderPreflight()`
3. Add i18n keys (EN + RU) in `frontend/src/i18n/index.tsx`
4. Add a `case` in `serverPreflightText` switch in `frontend/src/components/ExportPanel.tsx`

### Dev mode — no render restrictions

`backend/src/render/preflightCapabilities.ts` returns `DEV_CAPABILITIES` when
`NODE_ENV !== 'production'`: no resolution, fps, duration, quality, or complexity limits.
`backend/src/config.ts` also uses permissive defaults in dev (7680×4320, 240 fps, 100 Mbps).
If you need to test production limits locally, set `NODE_ENV=production` in your `.env`.

## Font loading

- Frontend fonts: `FontFace` API → `document.fonts.add()` (main thread) / `self.fonts.add()` (worker).
  Loaded lazily in `frontend/src/visualizer/fontLoader.ts` and `frontend/src/visualizer/VisualizerWorker.ts → syncFonts()`.
- Server fonts: `GlobalFonts.register(Buffer, familyName)` from `@napi-rs/canvas`.
  **Use `GlobalFonts.register`, NOT `GlobalFonts.registerFromData`** — the latter does not exist
  in the installed version. Loaded in `backend/src/render/fonts.ts → preloadFonts()`.
- Google Fonts CSS returns multiple `@font-face` blocks (cyrillic-ext, cyrillic, latin-ext, latin).
  Always extract the `/* latin */` block using `parseWoff2Url()` to get the correct glyphs.
