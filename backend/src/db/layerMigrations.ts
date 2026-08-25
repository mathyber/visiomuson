/**
 * Permanent, idempotent replacement for the one-off scripts used while migrating `Layer`'s wire
 * format (shape/text/image params-bag, migration phases 3/4a/4b) — a hand-run script had to touch
 * every place that understood the OLD shape by hand, including two backend spots that got missed
 * and briefly caused real image files to be deleted on save. This runs automatically wherever a
 * project is read (see `GET /:id` in `../projects/routes.ts`), so old-format data self-heals on
 * next access instead of relying on a human remembering to run a script — and doubles as the
 * eventual production migration: shipping every phase's frontend/backend code together and letting
 * this run against whatever shape production data is already in needs no separate migration event.
 *
 * Each phase that changes `Layer`'s wire format again (subtitles-specific fields, `processors[]`,
 * final `modules[]` merge) appends one more `{ toVersion, apply }` step to `STEPS` below — never
 * edit an already-shipped step, since old data may still be sitting at that version.
 */

import { randomUUID } from 'node:crypto';

type AnyLayer = Record<string, unknown>;

const SHAPE_KEYS = ['shapeStyle', 'shapeGeometry', 'shapeRepeat', 'shapeAudio'] as const;
const TEXT_KEYS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'textColor', 'textDecoration', 'textStrokeEnabled', 'textStrokeColor', 'textStrokeOpacity', 'textStrokeWidth', 'textAlign', 'textLineHeight'] as const;
const IMAGE_KEYS = ['imageDataUrl', 'imageName', 'isAnimatedGif', 'fit'] as const;

/** v0 → v1: shape/text(+subtitles)/image bespoke fields collapse into `shapeParams`/`textParams`/`imageParams`. */
function migrateToV1(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };

  if (layer.layerType === 'shape' && (layer.shapeStyle || layer.shapeGeometry || layer.shapeRepeat || layer.shapeAudio)) {
    const style = (layer.shapeStyle as AnyLayer) ?? {};
    const geom = (layer.shapeGeometry as AnyLayer) ?? {};
    const repeat = (layer.shapeRepeat as AnyLayer) ?? {};
    const audio = (layer.shapeAudio as AnyLayer) ?? {};
    layer.shapeParams = {
      ...(layer.shapeParams as AnyLayer ?? {}),
      renderMode: style.renderMode, fillColor: style.fillColor, fillOpacity: style.fillOpacity,
      strokeColor: style.strokeColor, strokeOpacity: style.strokeOpacity, strokeWidth: style.strokeWidth,
      width: geom.width, height: geom.height, cornerRadius: geom.cornerRadius, sides: geom.sides, lineCap: geom.lineCap,
      repeatCount: repeat.repeatCount, layout: repeat.layout, gapX: repeat.gapX, gapY: repeat.gapY,
      radialRadius: repeat.radialRadius, radialStartAngle: repeat.radialStartAngle,
      pulseMode: audio.pulseMode, pulseAmount: audio.pulseAmount,
    };
  }
  for (const k of SHAPE_KEYS) delete layer[k];
  // Dead fields drawShape/buildShapeOffsets never read — dropped even from already-partial shapeParams.
  if (layer.shapeParams && typeof layer.shapeParams === 'object') {
    const p = { ...(layer.shapeParams as AnyLayer) };
    delete p.distributionMode; delete p.jitter; delete p.autoFitToCanvas; delete p.seed;
    layer.shapeParams = p;
  }

  if ((layer.layerType === 'text' || layer.layerType === 'subtitles') && TEXT_KEYS.some(k => layer[k] !== undefined)) {
    const textParams: AnyLayer = { ...(layer.textParams as AnyLayer ?? {}) };
    for (const key of TEXT_KEYS) {
      if (layer[key] !== undefined) textParams[key] = layer[key];
    }
    layer.textParams = textParams;
  }
  for (const k of TEXT_KEYS) delete layer[k];

  if (layer.layerType === 'image' && IMAGE_KEYS.some(k => layer[k] !== undefined)) {
    const imageParams: AnyLayer = { ...(layer.imageParams as AnyLayer ?? {}) };
    for (const key of IMAGE_KEYS) {
      if (layer[key] !== undefined) imageParams[key] = layer[key];
    }
    layer.imageParams = imageParams;
  }
  for (const k of IMAGE_KEYS) delete layer[k];

  return layer;
}

/** v1 → v2: `layerType` (undefined = 'effect') collapses into `modules[0]`, migration phase 7 step 2.
 * Only the discriminator moves — the generator's own fields (`effect`/`shapeParams`/`textParams`/
 * `imageParams`/`spectrumStyle`+`spectrumParams`/`threeDEffect`+`threeDParams`/`text`+`cues` etc.)
 * stay exactly where they already are; `modules[0].params` is deliberately left empty, same
 * "order/discriminator only, not a full params bag" choice already made for `processors[]` in
 * phase 6b. `id: type` mirrors `defaultProcessorInstances()`'s convention (one instance per type in
 * v1, so the type name alone is a stable, sufficient id). */
function migrateToV2(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };
  // Layers already carrying a valid `modules[]` (e.g. a freshly created default layer that never
  // got a `schemaVersion` stamped) are already on the new shape — rebuilding from `layerType` here
  // would silently clobber their real generator type with the 'effect' fallback, since they never
  // had `layerType` to begin with.
  if (!Array.isArray(layer.modules) || layer.modules.length === 0) {
    const generatorType = typeof layer.layerType === 'string' ? layer.layerType : 'effect';
    layer.modules = [{ id: generatorType, type: generatorType, enabled: true, params: {} }];
  }
  delete layer.layerType;
  return layer;
}

/** v2 → v3: the fused `layerMotion` processor step splits into independent `transform` +
 * `layerMotion` steps (Transform/Motion split). Only matters for layers whose `processors[]` was
 * already persisted (i.e. someone had opened the reorder UI, ModuleChainList.tsx, before this
 * split shipped) — a fresh/untouched layer has no `processors[]` and just picks up the new
 * default order for free. For an already-persisted array, insert `transform` (enabled: true,
 * matching "always ran" — same as `layerMotion` itself always being enabled by default) directly
 * before its `layerMotion` entry, preserving that layer's exact custom order otherwise. No-op if
 * `transform` is already present (idempotent) or `layerMotion` isn't in the array at all. */
function migrateToV3(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };
  const processors = layer.processors;
  if (!Array.isArray(processors) || processors.length === 0) return layer;
  const hasTransform = processors.some(p => (p as AnyLayer)?.type === 'transform');
  const motionIndex = processors.findIndex(p => (p as AnyLayer)?.type === 'layerMotion');
  if (hasTransform || motionIndex === -1) return layer;
  const next = [...processors];
  next.splice(motionIndex, 0, { id: 'transform', type: 'transform', enabled: true });
  layer.processors = next;
  return layer;
}

/** v3 → v4: `opacity` moves from an always-applied `Layer` field composited at the very end (after
 * the whole processor chain) into its own 'opacity' processor step, so it becomes reorderable/
 * bypassable like the others — `blendMode` stays exactly where it was (still applied only at that
 * same final "composite onto the working canvas" draw, since it needs the shared canvas other
 * layers are already on, not just this layer's own buffer — see CLAUDE.md/PostFxProcessor.ts).
 * Every existing layer implicitly "ran" opacity at the end before this, so append an enabled
 * 'opacity' entry to whatever `processors` it already has (or start one), matching the always-
 * applied behavior it's replacing. No-op if 'opacity' is already present (idempotent), and no-op
 * if `layer.opacity` is the default 1 — a step that scales alpha by 1 is visually inert, so
 * skipping it there keeps the chain clean for layers that never touched opacity. */
function migrateToV4(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };
  const processors = Array.isArray(layer.processors) ? layer.processors : [];
  if (processors.some(p => (p as AnyLayer)?.type === 'opacity')) return layer;
  if (layer.opacity === undefined || layer.opacity === 1) return layer;
  layer.processors = [...processors, { id: 'opacity', type: 'opacity', enabled: true }];
  return layer;
}

/** v4 → v5: `opacity`/`postFx` fold from fixed processor-chain steps into `'plugin'` kinds
 * (`BUILTIN_PROCESSOR_REGISTRY`'s `opacity`/`postFx` entries — see `LAYER_PROCESSOR_TYPES`'s doc
 * comment in `shared/modules/types.ts`). Converts any existing `processors[]` entry of type
 * 'opacity'/'postFx' into the equivalent plugin instance, pulling its value from the layer's old
 * flat `opacity`/`postFx` field — the only place that value ever lived pre-v5. A flat value with no
 * matching chain entry never actually applied (the chain is opt-in, see `resolveProcessorChain.ts`)
 * — its old value is just dropped along with the now-meaningless field, not synthesized into a new
 * instance that would start applying it for the first time. */
function migrateToV5(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };
  const processors = Array.isArray(layer.processors) ? layer.processors : [];
  const postFx = (layer.postFx && typeof layer.postFx === 'object') ? layer.postFx as AnyLayer : {};
  const opacity = typeof layer.opacity === 'number' ? layer.opacity : 1;
  layer.processors = processors.map((pRaw) => {
    const p = pRaw as AnyLayer;
    if (p?.type === 'opacity') {
      return { id: randomUUID(), type: 'plugin', kind: 'opacity', enabled: p.enabled ?? true, params: { opacity } };
    }
    if (p?.type === 'postFx') {
      return { id: randomUUID(), type: 'plugin', kind: 'postFx', enabled: p.enabled ?? true, params: { ...postFx } };
    }
    return p;
  });
  delete layer.opacity;
  delete layer.postFx;
  return layer;
}

const COLOR_GRADE_KEYS = ['brightness', 'contrast', 'saturation', 'hueRotateDeg', 'grayscale', 'sepia', 'invert'];

/** Splits one `{ type: 'plugin', kind: 'postFx' }` instance into up to two — `kind: 'blur'`
 * (`blurPx`) and `kind: 'colorGrade'` (the other 7 fields) — mirroring `BUILTIN_PROCESSOR_REGISTRY`'s
 * post-split shape (`blur`/`colorGrade` replacing the old combined `postFx`, see
 * `LAYER_PROCESSOR_TYPES`'s doc comment in `shared/modules/types.ts`). Order matters for visual
 * parity with the old combined CSS filter string (blur listed first in `buildLayerPostFxFilter`,
 * so applied first) — blur must run before colorGrade in the chain, hence pushing it first below.
 * Drops a half with nothing configured on it (params only ever holds keys the user actually
 * touched — see `ModuleChainList.tsx`'s `SchemaParamsPanel` usage), except when NEITHER half has
 * anything configured (an added-but-never-touched postFx step): keeps a bare colorGrade instance
 * rather than silently deleting the user's step entirely. Every other instance (any other kind, or
 * an already-split blur/colorGrade from a prior run) passes through unchanged. */
function splitPostFxInstance(pRaw: unknown): AnyLayer[] {
  const p = pRaw as AnyLayer;
  if (!p || p.type !== 'plugin' || p.kind !== 'postFx') return [p];

  const params = (p.params && typeof p.params === 'object') ? p.params as AnyLayer : {};
  const hasBlur = 'blurPx' in params;
  const hasColorGrade = COLOR_GRADE_KEYS.some((k) => k in params) || !hasBlur;
  const enabled = p.enabled ?? true;
  const out: AnyLayer[] = [];
  if (hasBlur) {
    out.push({ id: randomUUID(), type: 'plugin', kind: 'blur', enabled, params: { blurPx: params.blurPx } });
  }
  if (hasColorGrade) {
    out.push({
      id: randomUUID(), type: 'plugin', kind: 'colorGrade', enabled,
      params: Object.fromEntries(COLOR_GRADE_KEYS.filter((k) => k in params).map((k) => [k, params[k]])),
    });
  }
  return out;
}

/** v5 → v6: the combined `postFx` plugin kind (blur + 7-field color grade in one CSS filter
 * string) splits into two independently reorderable/bypassable kinds, `blur` and `colorGrade` —
 * see `splitPostFxInstance`'s doc comment for the actual conversion and why blur is ordered
 * first. */
function migrateToV6(layerIn: AnyLayer): AnyLayer {
  const layer: AnyLayer = { ...layerIn };
  const processors = Array.isArray(layer.processors) ? layer.processors : [];
  layer.processors = processors.flatMap(splitPostFxInstance);
  return layer;
}

interface MigrationStep {
  toVersion: number;
  apply: (layer: AnyLayer) => AnyLayer;
}

/** Append future phases here — never mutate a step that has already shipped. */
const STEPS: MigrationStep[] = [
  { toVersion: 1, apply: migrateToV1 },
  { toVersion: 2, apply: migrateToV2 },
  { toVersion: 3, apply: migrateToV3 },
  { toVersion: 4, apply: migrateToV4 },
  { toVersion: 5, apply: migrateToV5 },
  { toVersion: 6, apply: migrateToV6 },
];

export const CURRENT_LAYER_SCHEMA_VERSION = STEPS[STEPS.length - 1]?.toVersion ?? 0;

/** Runs every step this layer hasn't reached yet, in order. Idempotent: a layer already at
 * `CURRENT_LAYER_SCHEMA_VERSION` passes through untouched. */
export function migrateLayer(layerRaw: unknown): { layer: AnyLayer; changed: boolean } {
  if (!layerRaw || typeof layerRaw !== 'object') return { layer: (layerRaw as AnyLayer) ?? {}, changed: false };
  let layer = layerRaw as AnyLayer;
  let version = typeof layer.schemaVersion === 'number' ? layer.schemaVersion : 0;
  let changed = false;
  for (const step of STEPS) {
    if (version >= step.toVersion) continue;
    layer = { ...step.apply(layer), schemaVersion: step.toVersion };
    version = step.toVersion;
    changed = true;
  }
  return { layer, changed };
}

/** Project-level twin of `migrateToV5`'s `postFx` half — `ProjectSettings.processors[]`/`.postFx`
 * are the exact same shape as a layer's (see `PluginProcessorInstance`'s doc comment), but live at
 * the top of `settings` rather than per-layer, so there's no per-layer `schemaVersion` to gate this
 * on. Written idempotently instead (like the pre-schemaVersion migration steps above): a no-op once
 * no `processors[]` entry has `type: 'postFx'` left to convert. No `opacity` half — `opacity` was
 * always layer-only, never offered at project scope. */
function migrateProjectLevelPostFx(settings: AnyLayer): { settings: AnyLayer; changed: boolean } {
  const processors = Array.isArray(settings.processors) ? settings.processors : [];
  if (!processors.some((p) => (p as AnyLayer)?.type === 'postFx')) return { settings, changed: false };

  const postFx = (settings.postFx && typeof settings.postFx === 'object') ? settings.postFx as AnyLayer : {};
  const next = { ...settings };
  next.processors = processors.map((pRaw) => {
    const p = pRaw as AnyLayer;
    if (p?.type !== 'postFx') return p;
    return { id: randomUUID(), type: 'plugin', kind: 'postFx', enabled: p.enabled ?? true, params: { ...postFx } };
  });
  delete next.postFx;
  return { settings: next, changed: true };
}

/** Project-level twin of `migrateToV6`'s split — reuses `splitPostFxInstance` directly since
 * `ProjectSettings.processors[]` is the exact same shape as a layer's. Idempotent (no `postFx`-kind
 * instance left to split = no-op), same reasoning as `migrateProjectLevelPostFx` above. */
function migrateProjectLevelPostFxSplit(settings: AnyLayer): { settings: AnyLayer; changed: boolean } {
  const processors = Array.isArray(settings.processors) ? settings.processors : [];
  if (!processors.some((p) => (p as AnyLayer)?.type === 'plugin' && (p as AnyLayer)?.kind === 'postFx')) {
    return { settings, changed: false };
  }
  return { settings: { ...settings, processors: processors.flatMap(splitPostFxInstance) }, changed: true };
}

/** Parses `settings` JSON, migrates every layer, and re-serializes only if something changed
 * (so callers can skip a DB write when nothing needed migrating). Malformed JSON / missing
 * `layers` array is returned unchanged — not this function's job to repair structural corruption. */
export function migrateProjectSettings(settingsRaw: string | null | undefined): { settings: string; changed: boolean } {
  const fallback = settingsRaw ?? '{}';
  if (!settingsRaw) return { settings: fallback, changed: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(settingsRaw);
  } catch {
    return { settings: fallback, changed: false };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { layers?: unknown }).layers)) {
    return { settings: fallback, changed: false };
  }

  let settings = parsed as AnyLayer & { layers: unknown[] };
  let changed = false;
  settings.layers = settings.layers.map((layer) => {
    const result = migrateLayer(layer);
    if (result.changed) changed = true;
    return result.layer;
  });

  const postFxResult = migrateProjectLevelPostFx(settings);
  if (postFxResult.changed) {
    settings = postFxResult.settings as typeof settings;
    changed = true;
  }

  const splitResult = migrateProjectLevelPostFxSplit(settings);
  if (splitResult.changed) {
    settings = splitResult.settings as typeof settings;
    changed = true;
  }

  return { settings: changed ? JSON.stringify(settings) : settingsRaw, changed };
}
