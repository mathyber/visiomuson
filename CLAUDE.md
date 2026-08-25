# Visiomuson - Notes for Claude

## Adding new Layer fields

The old rule here was "touch 5 places for every new field" (`client.ts`, both render engines,
UI, i18n) because `VisualizerEngine.ts`/`OfflineRenderWorker.ts` each re-implemented every
generator and the fixed post-stack by hand. The module-chain migration (see git history /
`resolveGeneratorType.ts`, `resolveProcessorChain.ts`, `shared/modules/`) removed that
duplication: both engines now dispatch through the *same* shared functions, so which places you
touch depends on **what kind of field** you're adding, and it's usually far fewer than 5.

### Case A — a new param on an existing generator (effect/spectrum/shape/text/image/3d/subtitles)

This is the common case. Both render engines already call the exact same shared draw code
(`resolveGeneratorType(layer)` picks the branch, then `drawShape`/`drawText`/`renderSpectrum`/
`BaseEffect.draw`/`BaseThreeDScene` from `shared/` runs identically in both) — you do **not**
touch `VisualizerEngine.ts` or `OfflineRenderWorker.ts` for this.

```text
[ ] effect/spectrum/3d: that definition's own file (params schema + draw() read the same object)
[ ] shape/text: shapeSchema.ts / textSchema.ts (+ shared/renderUtils.ts's drawShape/drawText if the
    schema alone doesn't make it render — see each file's existing pattern)
[ ] image: imageSchema.ts (+ shared/renderUtils.ts if it affects draw, not just asset loading —
    image is the one generator whose *asset loading/caching* genuinely differs per engine:
    VisualizerEngine.ts's `getLayerImageSource` vs OfflineRenderWorker.ts's
    `imageBitmapCache`/`gifFrameCache`, so a param that changes how images are decoded/cached is
    the one case in this bucket that can still need both-engines changes)
[ ] frontend/src/components/* - UI controls, if not already schema-driven via SchemaParamsPanel
[ ] frontend/src/i18n/index.tsx - EN + RU labels, if user-facing
```

### Pixel constants in effect/spectrum draw() code — write them as if always at 1080p

Both engines' per-layer draw loop apply `ctx.scale(resScale, resScale)` (`resScale` from
`generatorResScale()` in `shared/renderUtils.ts`) before calling a spectrum/effect generator's
`draw()`, and pass it *logical* (1080p-equivalent) `width`/`height` instead of the real buffer
pixel dimensions. Canvas2D's `lineWidth`/`shadowBlur`/arc radii/text are all specified in that
transformed user-space, so a hardcoded pixel constant (`const radius = 26`) is automatically
correct at any resolution — **do not** multiply it by a manual `resScale`/`heightScale` yourself;
that was the pre-this-fix workaround and is redundant now (harmless if left in old code — it
resolves to an inert ~1× once given logical dimensions — but don't add new ones).

The one case that still needs real device pixels: an effect that sizes its *own* internal
offscreen working canvas (a downscaled simulation grid, a full-frame bake buffer) off
width/height, where you want that buffer's detail to keep scaling up on higher real export
resolutions instead of capping at 1080p-equivalent. Recover the real dimensions via
`params.__resScale` (injected at the same call sites): `realWidth = width * params.__resScale`.
Build/cache that internal buffer at the real size, but when compositing it back onto the effect's
own `ctx`, pass the *logical* width/height as the explicit destination size to `drawImage` (not
the image's natural size) — the active transform then correctly stretches the real-resolution
source back to fill the real canvas. See `LiquidBlobEffect.ensureField`, `FireEffect.init`, and
`LightningEffect`'s strike bake for the pattern. Shape (`drawShape`) already does its own internal
`Math.min(w,h)/1080` normalization and isn't wrapped by the chokepoint; text/image are
fit/fraction-based (no hardcoded px constants) and also aren't wrapped; 3D effects (`threeDEffects/`)
are a separate Three.js world-space problem this 2D ctx transform can't reach.

### Case B — a new *fixed* processor step (crop/pulse/warp/transform/layerMotion are the v1 set)

Only for a step that genuinely needs to be a **singleton with cross-step coupling** — today that
means only Crop/Transform/Pulse, which share a mutable pulse-pivot tracked across the switch in
`runProcessorStep` (crop/transform write it, pulse reads it — see that function's own comments).
Everything else that's self-contained (single/flat params, no shared state with a sibling step)
should be a `'plugin'` kind instead (below), even if it's expected to be used at most once per
layer — `opacity`/`postFx` used to be fixed steps here too and were folded into plugin kinds for
exactly this reason (see `LAYER_PROCESSOR_TYPES`'s doc comment in `shared/modules/types.ts`).

Fixed steps are dispatched via a fixed switch (`LAYER_PROCESSOR_TYPES`), not a generic registry
loop — adding one is a real multi-file change, not a doc exercise:

```text
[ ] frontend/src/visualizer/shared/modules/types.ts          - add to LAYER_PROCESSOR_TYPES
[ ] frontend/src/visualizer/shared/modules/processors/       - new ProcessorModule implementation
[ ] frontend/src/visualizer/shared/modules/resolveProcessorChain.ts - default order/enabled
[ ] VisualizerEngine.ts + OfflineRenderWorker.ts             - add the case to runProcessorStep
    (per-layer loop, project-level loop, and VisualizerEngine.ts's thumbnail loop — 3 call sites,
    not 2, if the step is layer-only or project also needs it)
[ ] frontend/src/components/layersSidebar/ModuleChainList.tsx - new chain-item body
[ ] frontend/src/components/ProjectModuleChainList.tsx       - new chain-item body, unless the
    field genuinely has no project-wide meaning (like opacity) — still needs a dead-but-type-safe
    entry/case there to satisfy `Record<LayerProcessorType, ...>`/switch exhaustiveness, since it
    shares the same union type; excluded from that component's `availableTypes` instead
[ ] frontend/src/i18n/index.tsx                              - EN + RU labels
[ ] backend/src/db/layerMigrations.ts                        - if splitting/renaming an EXISTING
    type (like the transform/motion split did), OR if the new type gates a field that was already
    always-applied outside the chain before. A genuinely new type/field with no prior always-on
    behavior needs no migration: untouched layers have no `processors[]` yet and pick up new
    defaults for free.
```

### Case B2 — a new built-in `'plugin'` processor kind (opacity/blur/colorGrade/glitch/vhs/... — the common case)

The default choice for a new processor unless it needs Case B's cross-step coupling. One new
`ProcessorModule` file (mirror `GlitchProcessor.ts`'s or `OpacityProcessor.ts`'s shape — reads its
params flat off `PluginProcessorInstance.params`, not a nested `Layer` field) plus one entry in
`processors/builtinRegistry.ts`'s `BUILTIN_PROCESSOR_REGISTRY`. Both engines' dispatch (the single
generic `case 'plugin'`) and the "Прочее…" picker read the registry generically — no per-kind
changes needed there, no i18n keys either (`BUILTIN_PROCESSOR_REGISTRY` entries carry their own
inline `{en, ru}` labels). Available at both layer and project scope automatically, since
`PluginProcessorInstance`'s shape (and the registry) aren't scope-specific.

### Case C — a new generator type (an 8th one, alongside effect/spectrum/shape/text/image/subtitles/3d)

Also a real multi-file change — `LAYER_GENERATOR_TYPES`/`resolveGeneratorType`, both engines'
generator-dispatch branch, `layers/layerFactories.ts`, `layersSidebar/layerPresentation.tsx` and
`LayerEditorFrame.tsx` (icons/names/summaries), plus i18n. Rare in practice — this is the kind of
change the module-chain migration was building toward generalizing away, not something that
happens often today.

### Case D — a true layer-level field (blendMode, transform, startTime/segments, schemaVersion)

These apply uniformly regardless of generator/processor — usually just `client.ts`'s `Layer`
interface plus wherever that concern is centralized (blendMode: the single composite step at the
end of each engine's per-layer loop, since it needs the shared working canvas other layers are
already on — a buffer-in/buffer-out chain step can't see that, see Case B; `Layer.transform`
itself: `applyManualLayerTransform` in `shared/renderUtils.ts`, via `TransformProcessor` in the
main chain — see Case B's Transform/Motion note; the combined `applyLayerTransform` is only for
the simplified thumbnail paths now). `opacity` used to live here too but moved into the processor
chain as a `'plugin'` kind (Case B2) — it only scales this layer's own buffer, no shared-canvas
dependency like blendMode's, so it could become a normal reorderable/bypassable step.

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

## Adding a new 3D effect (generator type `'3d'`)

One new file, same shape as adding a 2D effect (see docs/EFFECTS_GUIDE.md "Новый Effect"), *not*
Case C above: `THREE_D_REGISTRY` already covers every 3D effect generically, you're adding an
entry to it, not a new generator type.

1. Create `frontend/src/visualizer/threeDEffects/MyScene.ts` — a `BaseThreeDScene` subclass
   (`build()`/`update()`/`dispose()`, mirrors `frontend/src/visualizer/shared/effects/BaseEffect.ts`)
   plus its `ThreeDEffectDefinition` (icon/label/audioBias/params).
2. Add one entry to `THREE_D_REGISTRY` in `frontend/src/visualizer/threeDEffects/registry.ts`.

Picker card, layer header thumbnail, live preview, and local export/recording all pick it up
automatically — none of them know about individual 3D effects, only the registry.

Lives alongside `threeDEffects/`, not with the rest of `shared/`, because it depends on `three`,
which the backend has no reason to load even hypothetically (unlike the 2D path above).

## Adding a processor module

See Case B/B2 above for the file checklist — B2 (a `'plugin'` kind via `builtinRegistry.ts`) is the
default choice; Case B's fixed switch is now a 5-item tuple (`crop`/`pulse`/`warp`/`transform`/
`layerMotion`), reserved for the Crop/Transform/Pulse pivot-coupling case. A `ProcessorModule`
implementation (`frontend/src/visualizer/shared/modules/processors/*.ts`) is buffer-in/buffer-out
either way: `process(input: CanvasImageSource, output: Ctx2D, width, height, data, timeSec,
params?)` — a no-op implementation just draws `input` into `output` unchanged. `resolveProcessorChain.ts`
decides the order/defaults; `ModuleChainList.tsx` is the reorder/bypass UI — a fixed step reuses its
own hand-written detail-control component, a `'plugin'` instance renders `SchemaParamsPanel`
generically off the registry's `params: ParamSchema`.

## Module-chain migration — v1 scope boundaries

`Layer.modules[0]` is the generator discriminator (`resolveGeneratorType()`), replacing the old
`layerType` enum. `Layer.processors[]` is a **separate** field for the fixed post-stack's
order/bypass — the original migration plan called for merging both into one `Layer.modules[]`
array (slot 0 = generator, rest = processors), but once `layerType` was actually gone, that merge
would have been a purely cosmetic API-shape change (both already work fine as independent
ordered-instance-list fields) at the cost of re-touching `ModuleChainList.tsx`,
`resolveProcessorChain.ts`, and both render engines again — skipped unless a real reason to
unify them shows up.

Also explicitly out of scope for v1, not oversights:
- **One generator per layer.** `modules[0]` is the only populated slot; no multi-generator
  branching/blending within a single layer.
- **No node-graph editor.** The processor chain is linear (FL Studio FX-chain style), not
  arbitrary branching (TouchDesigner/Blender style) — the audience isn't VFX artists.
- **No audio-modulation matrix.** Binding an arbitrary module param to an arbitrary audio source
  (LFO-style) is a good idea for later, deliberately not part of this migration.
- **Generator params aren't a schema-validated bag on `modules[0].params`.** They still live on
  their existing flat `Layer` fields (`effect`+`effectParams`, `shapeParams`, `textParams`,
  `imageParams`, `spectrumStyle`+`spectrumParams`, `threeDEffect`+`threeDParams`, `text`+`cues`) —
  `modules[0].params` is always `{}`. Only the discriminator moved.
