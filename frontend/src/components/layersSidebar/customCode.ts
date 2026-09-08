import type { L10n, ParamSchema } from '@shared/effects/definitions.js';
import type { Layer } from '../../api/client.js';

/**
 * Admin-only "own code" effect layer — the same `'aicustom'` generator/sandbox as an AI effect
 * (identical `effectParams.aiSource`/`aiParamSchema` storage, identical render dispatch in both
 * engines), with a hand-written code editor in place of the prompt UI. `aiManualCode` is the only
 * thing distinguishing the two, so nothing about rendering, export, thumbnails or the params panel
 * needed a new branch — see CustomCodeSection.tsx / AiEffectLayerPanel.tsx.
 *
 * Mirrored in backend/src/aiEffects/sanitizeParamSchema.ts's RESERVED_KEYS so a generated param
 * can never collide with it.
 */
export const CUSTOM_CODE_MARKER_KEY = 'aiManualCode';

export function isCustomCodeLayer(layer: Layer): boolean {
  return layer.effect === 'aicustom' && layer.effectParams?.[CUSTOM_CODE_MARKER_KEY] === true;
}

/** Cap the backend applies when persisting an effect to the library (routes.ts's
 * MAX_PREVIOUS_CODE_LENGTH). Checked only at save time — the editor itself imposes no length
 * limit, and a longer effect still runs fine as a plain layer. */
export const MAX_CUSTOM_CODE_LENGTH = 8000;

/** backend/src/aiEffects/sanitizeParamSchema.ts's MAX_PARAMS — anything beyond this is silently
 * dropped on save to the library, so the editor rejects it up front instead. */
const MAX_PARAMS = 6;
const MAX_KEY_LENGTH = 32;
const KEY_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Hand-synced copy of backend/src/aiEffects/sanitizeParamSchema.ts's RESERVED_KEYS (see that
 * file for why each is reserved) — kept client-side so the editor can *explain* a rejected key
 * instead of the entry just vanishing on save. Case-insensitive. */
const RESERVED_KEYS = new Set([
  'opacity', 'blendmode', 'palette', 'color', 'colors',
  'crossingsources', 'crossing', 'crossings',
  'starttime', 'endtime', 'segments',
  'transform', 'position', 'x', 'y', 'rotation', 'scale', 'scalex', 'scaley',
  'mirrorx', 'mirrory', 'offsetx', 'offsety',
  'sensitivity', 'smoothing', 'layersensitivity', 'layersmoothing',
  'floorcut', 'power', 'amplitude',
  'width', 'height', 'time', 'deltatime', 'font',
  'aisource', 'aiprompt', 'aiparamschema', 'aifont', 'aifixhistory', 'aisuggestedpalette',
  'aisavedeffectid', 'aisavedeffectname', 'aiglobaleffectid', 'aiglobaleffectname',
  'aiprompthadimage', 'aifixhadimage', 'aimanualcode',
  'input',
]);

/** Starting point for a brand new custom-code layer: draws something immediately (so the layer
 * isn't a blank canvas until the first Apply) and demonstrates both the `draw` signature and the
 * params-schema format below. */
export const CUSTOM_CODE_STARTER = `function draw(ctx, data, width, height, palette, params) {
  const cx = width / 2;
  const cy = height / 2;
  const radius = 120 + data.energy * 260 * params.reactivity;

  ctx.strokeStyle = palette[1] || palette[0];
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}`;

export const CUSTOM_CODE_STARTER_SCHEMA: ParamSchema = {
  reactivity: { type: 'number', label: { en: 'Reactivity', ru: 'Реактивность' }, default: 1, min: 0, max: 3, step: 0.05 },
};

export function stringifyParamSchema(schema: ParamSchema): string {
  return JSON.stringify(schema, null, 2);
}

export type ParamSchemaParseResult =
  | { ok: true; schema: ParamSchema }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Accepts either a full `{en, ru}` pair or a single string (same label in both languages) — the
 * shorthand exists purely so a hand-written schema doesn't need a two-key object per param. */
function parseLabel(raw: unknown, key: string): L10n | null {
  if (raw === undefined) return { en: key, ru: key };
  if (typeof raw === 'string') return raw.trim() ? { en: raw.trim(), ru: raw.trim() } : null;
  if (isPlainObject(raw) && typeof raw.en === 'string' && typeof raw.ru === 'string') {
    return { en: raw.en, ru: raw.ru };
  }
  return null;
}

/**
 * Parses the params-schema JSON the admin typed into a real `ParamSchema`, rejecting (rather than
 * silently dropping, the way the backend's best-effort sanitizer does for model output) anything
 * that wouldn't survive a save to the library — an author who typed something wrong wants to be
 * told, not to discover the knob missing later.
 *
 * Deliberately limited to the same five types the AI path supports (number/boolean/color/text/
 * image); `select` renders fine locally but is dropped by sanitizeStoredParamSchema on save, so
 * allowing it here would create exactly the local/saved mismatch this function exists to prevent.
 */
export function parseParamSchemaJson(text: string): ParamSchemaParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, schema: {} };

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (err) {
    return { ok: false, error: `JSON: ${(err as Error).message}` };
  }
  if (!isPlainObject(raw)) return { ok: false, error: 'JSON must be an object: { "paramKey": { ... } }' };

  const entries = Object.entries(raw);
  if (entries.length > MAX_PARAMS) return { ok: false, error: `Too many params: ${entries.length} (max ${MAX_PARAMS})` };

  const schema: ParamSchema = {};
  for (const [key, rawDef] of entries) {
    if (key.length > MAX_KEY_LENGTH || !KEY_RE.test(key)) {
      return { ok: false, error: `Invalid param key "${key}" — letters/digits/underscore, must not start with a digit, max ${MAX_KEY_LENGTH} chars` };
    }
    if (RESERVED_KEYS.has(key.toLowerCase())) {
      return { ok: false, error: `Param key "${key}" is reserved — pick another name` };
    }
    if (!isPlainObject(rawDef)) return { ok: false, error: `Param "${key}" must be an object` };

    const label = parseLabel(rawDef.label, key);
    if (!label) return { ok: false, error: `Param "${key}": label must be a string or { "en": "...", "ru": "..." }` };

    if (rawDef.type === 'number') {
      const { min, max, default: def, step } = rawDef;
      if (typeof min !== 'number' || typeof max !== 'number' || typeof def !== 'number'
        || !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(def)) {
        return { ok: false, error: `Param "${key}": number needs finite "min", "max" and "default"` };
      }
      if (min >= max) return { ok: false, error: `Param "${key}": "min" must be less than "max"` };
      if (def < min || def > max) return { ok: false, error: `Param "${key}": "default" is outside min…max` };
      const stepOk = typeof step === 'number' && Number.isFinite(step) && step > 0;
      schema[key] = { type: 'number', label, default: def, min, max, ...(stepOk ? { step } : {}) };
    } else if (rawDef.type === 'boolean') {
      if (typeof rawDef.default !== 'boolean') return { ok: false, error: `Param "${key}": boolean needs a true/false "default"` };
      schema[key] = { type: 'boolean', label, default: rawDef.default };
    } else if (rawDef.type === 'color') {
      if (typeof rawDef.default !== 'string' || !rawDef.default.trim()) {
        return { ok: false, error: `Param "${key}": color needs a CSS color string "default"` };
      }
      schema[key] = { type: 'color', label, default: rawDef.default.trim() };
    } else if (rawDef.type === 'text') {
      if (rawDef.default !== undefined && typeof rawDef.default !== 'string') {
        return { ok: false, error: `Param "${key}": text "default" must be a string` };
      }
      schema[key] = { type: 'text', label, default: rawDef.default ?? '' };
    } else if (rawDef.type === 'image') {
      schema[key] = { type: 'image', label, default: null };
    } else {
      return { ok: false, error: `Param "${key}": unknown type ${JSON.stringify(rawDef.type)} — use number, boolean, color, text or image` };
    }
  }
  return { ok: true, schema };
}
