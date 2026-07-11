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
