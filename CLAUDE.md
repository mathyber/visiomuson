# Visiomuson - Notes for Claude

## Adding new Layer fields

Every time a new field is added to the `Layer` interface, keep the current rendering paths in sync.
Missing one path can make the feature work in preview but disappear from exported video.

### Required places

1. `frontend/src/api/client.ts` - `Layer` interface and explicit project serialization.
2. `frontend/src/visualizer/VisualizerEngine.ts` - live preview render loop.
3. `frontend/src/visualizer/VisualizerWorker.ts` - local recording worker.
4. `frontend/src/offline/OfflineRenderWorker.ts` - local WebCodecs export.
5. `frontend/src/components/*` - UI controls, if user-facing.
6. `frontend/src/i18n/index.tsx` - EN/RU labels, if user-facing.

### Checklist pattern

When adding a field like `fontStyle`:

```text
[ ] frontend/src/api/client.ts                 - add to Layer interface/serialization
[ ] frontend/src/visualizer/VisualizerEngine.ts - use in live preview
[ ] frontend/src/visualizer/VisualizerWorker.ts - use in recording worker
[ ] frontend/src/offline/OfflineRenderWorker.ts - use in local export
[ ] frontend/src/components/*                 - UI controls, if user-facing
[ ] frontend/src/i18n/index.tsx               - translation keys EN + RU, if user-facing
```

## Architecture overview

| Context | File | Canvas API |
|---|---|---|
| Live preview | `frontend/src/visualizer/VisualizerEngine.ts` | `CanvasRenderingContext2D` (RAF, main thread) |
| Local recording | `frontend/src/visualizer/VisualizerWorker.ts` | `OffscreenCanvasRenderingContext2D` (Web Worker) |
| Local WebCodecs export | `frontend/src/offline/OfflineRenderWorker.ts` | `OffscreenCanvasRenderingContext2D` (Web Worker) |

All three rendering paths must stay in sync.
