# Visiomuson - Notes for Claude

## Adding new Layer fields

Every time a new field is added to the `Layer` interface, keep the current rendering paths in sync.
Missing one path can make the feature work in preview but disappear from exported/recorded video.

### Required places

1. `frontend/src/api/client.ts` - `Layer` interface and explicit project serialization.
2. `frontend/src/visualizer/VisualizerEngine.ts` - live preview render loop.
3. `frontend/src/offline/OfflineRenderWorker.ts` - local WebCodecs export (also used for recording — see below).
4. `frontend/src/components/*` - UI controls, if user-facing.
5. `frontend/src/i18n/index.tsx` - EN/RU labels, if user-facing.

### Checklist pattern

When adding a field like `fontStyle`:

```text
[ ] frontend/src/api/client.ts                 - add to Layer interface/serialization
[ ] frontend/src/visualizer/VisualizerEngine.ts - use in live preview
[ ] frontend/src/offline/OfflineRenderWorker.ts - use in local export/recording
[ ] frontend/src/components/*                 - UI controls, if user-facing
[ ] frontend/src/i18n/index.tsx               - translation keys EN + RU, if user-facing
```

## Architecture overview

| Context | File | Canvas API |
|---|---|---|
| Live preview | `frontend/src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` (RAF, main thread) |
| Local WebCodecs export | `frontend/src/offline/OfflineRenderWorker.ts` | `OffscreenCanvasRenderingContext2D` (Web Worker) |

Both rendering paths must stay in sync.

"Recording" is not a separate live render path: `useRenderAndRecording.ts` captures audio only
(`LiveAudioRecorder`, via `MediaStreamAudioDestinationNode`), then feeds it into the same
`OfflineRenderWorker` pipeline used for regular export.

## `shared/` lives inside `frontend/` now

`shared/effects/`, `shared/spectrum/`, and the loose `shared/*.ts` utility files
(`audioData.ts`, `renderUtils.ts`, `canvas.ts`, `audioAnalysis.ts`, etc.) moved to
`frontend/src/visualizer/shared/`. The `@shared/*` import alias still resolves there
(`frontend/tsconfig.json` + `frontend/vite.config.ts`) — only the physical path changed,
so existing `@shared/...` imports across the codebase didn't need touching.

Why: the backend never actually used any of this beyond re-exporting `effectNames`/
`spectrumStyles` for `GET /api/config`, and nothing consumed that field (frontend builds its
effect/spectrum pickers straight from the registries in its own bundle) — dead weight, now
removed. Backend has zero `@shared` imports today.

That said, `shared/renderUtils.ts`'s `Ctx2D` interface (`frontend/src/visualizer/shared/canvas.ts`)
is deliberately typed to also satisfy `SKRSContext2D` (`@napi-rs/canvas`, a Node-side Skia
canvas) — never wired up, but if server-side 2D rendering comes back, the effects/spectrum
code itself is still portable as-is; only the backend would need its own path to this folder
again (or a package boundary), same as before the move. This does **not** extend to the 3D
effects below — WebGL has no Node equivalent, so that portability story doesn't apply there.

## Adding a new 3D effect (`layerType: '3d'`)

Diagnostic prototype (WebGL/three.js) — one new file, same shape as adding a 2D effect
(see docs/EFFECTS_GUIDE.md "Новый Effect"), *not* the 5-place Layer-fields checklist above:
that only applies when adding a new field to the `Layer` interface itself, and `threeDEffect`/
`threeDParams` already exist and cover every 3D effect generically.

1. Create `frontend/src/visualizer/threeDEffects/MyScene.ts` — a `BaseThreeDScene` subclass
   (`build()`/`update()`/`dispose()`, mirrors `frontend/src/visualizer/shared/effects/BaseEffect.ts`)
   plus its `ThreeDEffectDefinition` (icon/label/audioBias/params).
2. Add one entry to `THREE_D_REGISTRY` in `frontend/src/visualizer/threeDEffects/registry.ts`.

Picker card, layer header thumbnail, live preview, and local export/recording all pick it up
automatically — none of them know about individual 3D effects, only the registry.

Lives alongside `threeDEffects/`, not with the rest of `shared/`, because it depends on `three`,
which the backend has no reason to load even hypothetically (unlike the 2D path above).
