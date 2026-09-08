// Backend-local shape matching frontend/src/visualizer/shared/effects/definitions.ts's ParamDef/
// ParamSchema (number/boolean/color variants only — "select" is skipped for v1, adds an options-
// array the model would need to get right too). The backend never imports frontend `shared/` code
// (see CLAUDE.md's "shared/ lives inside frontend/ now" note) — this is a plain JSON shape kept in
// sync by hand, not a shared TS type; SchemaParamsPanel is what actually consumes it client-side.
type ParamDefOut =
  | { type: 'number'; label: { en: string; ru: string }; default: number; min: number; max: number; step?: number }
  | { type: 'boolean'; label: { en: string; ru: string }; default: boolean }
  | { type: 'color'; label: { en: string; ru: string }; default: string }
  | { type: 'text'; label: { en: string; ru: string }; default: string }
  | { type: 'image'; label: { en: string; ru: string }; default: null };

export type ParamSchemaOut = Record<string, ParamDefOut>;

const MAX_PARAMS = 6;
const MAX_KEY_LENGTH = 32;
const MAX_LABEL_LENGTH = 60;
const MAX_TEXT_DEFAULT_LENGTH = 200;
const KEY_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const COLOR_RE = /^#[0-9a-fA-F]{3,8}$|^[a-zA-Z]{3,20}$|^rgba?\([^)]{1,40}\)$|^hsla?\([^)]{1,40}\)$/;

// Every one of these is already a dedicated control somewhere else in the app (layer opacity/
// blend mode, transform, palette, crossing-detector selection, audio sensitivity/smoothing, the
// spectrum-common panel this effect already got wired into) — a parameter reusing one of these
// names is a near-certain duplicate of an existing control, not something genuinely specific to
// the generated effect's own logic. Case-insensitive.
const RESERVED_KEYS = new Set([
  'opacity', 'blendmode', 'palette', 'color', 'colors',
  'crossingsources', 'crossing', 'crossings',
  'starttime', 'endtime', 'segments',
  'transform', 'position', 'x', 'y', 'rotation', 'scale', 'scalex', 'scaley',
  'mirrorx', 'mirrory', 'offsetx', 'offsety',
  'sensitivity', 'smoothing', 'layersensitivity', 'layersmoothing',
  'floorcut', 'power', 'amplitude',
  'width', 'height', 'time', 'deltatime', 'font',
  // Internal bookkeeping keys this feature itself uses on the layer.
  'aisource', 'aiprompt', 'aiparamschema', 'aifont', 'aifixhistory', 'aisuggestedpalette',
  'aisavedeffectid', 'aisavedeffectname', 'aiglobaleffectid', 'aiglobaleffectname',
  'aiprompthadimage', 'aifixhadimage',
  // Marks a hand-written admin "own code" layer rather than a generated one — see
  // frontend/src/components/layersSidebar/customCode.ts.
  'aimanualcode',
  // Reserved for the AI processor target (AI_PROCESSOR_SYSTEM_PROMPT) — params.input is always
  // the layer's own already-rendered pixels, never a user-declared knob.
  'input',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeLabel(raw: unknown, fallbackKey: string): { en: string; ru: string } {
  const text = typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, MAX_LABEL_LENGTH) : fallbackKey;
  return { en: text, ru: text };
}

/**
 * Best-effort filter, never throws: entries that don't validate are silently dropped rather than
 * failing the whole generation over a schema hiccup (the code is the primary value; params are a
 * bonus). Reserved-key collisions are dropped for the same reason — see RESERVED_KEYS. Same
 * ParamDefOut shape (and therefore same allowed types) for both AI effects and the AI processor
 * target — both prompts (systemPrompt.ts) offer number/boolean/color/text/image identically.
 */
export function sanitizeParamSchema(raw: unknown): ParamSchemaOut {
  if (!Array.isArray(raw)) return {};

  const out: ParamSchemaOut = {};
  const seenKeys = new Set<string>();

  for (const entry of raw) {
    if (Object.keys(out).length >= MAX_PARAMS) break;
    if (!isPlainObject(entry)) continue;

    const key = entry.key;
    if (typeof key !== 'string' || key.length > MAX_KEY_LENGTH || !KEY_RE.test(key)) continue;
    if (RESERVED_KEYS.has(key.toLowerCase())) continue;
    if (seenKeys.has(key.toLowerCase())) continue;

    const label = sanitizeLabel(entry.label, key);

    if (entry.type === 'number') {
      const min = Number(entry.min);
      const max = Number(entry.max);
      const def = Number(entry.default);
      if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(def)) continue;
      if (min >= max || def < min || def > max) continue;
      const stepRaw = Number(entry.step);
      const step = Number.isFinite(stepRaw) && stepRaw > 0 ? stepRaw : undefined;
      out[key] = { type: 'number', label, default: def, min, max, ...(step !== undefined ? { step } : {}) };
      seenKeys.add(key.toLowerCase());
    } else if (entry.type === 'boolean') {
      out[key] = { type: 'boolean', label, default: entry.default === true };
      seenKeys.add(key.toLowerCase());
    } else if (entry.type === 'color') {
      const def = typeof entry.default === 'string' ? entry.default.trim() : '';
      if (!def || !COLOR_RE.test(def) || def.length > 32) continue;
      out[key] = { type: 'color', label, default: def };
      seenKeys.add(key.toLowerCase());
    } else if (entry.type === 'text') {
      // Empty default is fine here (unlike color, there's no "invalid" empty string) — an AI
      // effect might reasonably want a text field the user is expected to fill in themselves.
      const def = typeof entry.default === 'string' ? entry.default.slice(0, MAX_TEXT_DEFAULT_LENGTH) : '';
      out[key] = { type: 'text', label, default: def };
      seenKeys.add(key.toLowerCase());
    } else if (entry.type === 'image') {
      // No "default" concept — the model never supplies image data, only declares the slot; the
      // user always picks the actual image afterward via the (client-side, no backend upload for
      // v1) file picker this type renders.
      out[key] = { type: 'image', label, default: null };
      seenKeys.add(key.toLowerCase());
    }
    // Unknown/unsupported type -> entry silently dropped.
  }

  return out;
}

function sanitizeStoredLabel(raw: unknown, fallbackKey: string): { en: string; ru: string } {
  if (!isPlainObject(raw)) return sanitizeLabel(undefined, fallbackKey);
  const en = typeof raw.en === 'string' && raw.en.trim() ? raw.en.trim().slice(0, MAX_LABEL_LENGTH) : fallbackKey;
  const ru = typeof raw.ru === 'string' && raw.ru.trim() ? raw.ru.trim().slice(0, MAX_LABEL_LENGTH) : en;
  return { en, ru };
}

/**
 * Same validation rules as sanitizeParamSchema() above, adapted for the already-keyed object
 * shape a /saved or /global save request sends back (SaveEffectBody.paramSchema's doc comment) —
 * a snapshot of an earlier /generate or /refine response, with `default` baked to whatever the
 * layer's tuned values were at save time. Previously this data went through only a shallow "is it
 * a plain object under a size cap" check, on the reasoning that it's never executed, only shown
 * back to its own owner — true for a personal /saved effect, but not for a /global one, which is
 * served to and rendered by every visitor's SchemaParamsPanel/AiSandboxRunner (params.<key>.min/
 * max/default feed real slider bounds and sandbox param values there). Malformed or out-of-range
 * entries are dropped rather than failing the whole save, same best-effort posture as
 * sanitizeParamSchema() itself.
 */
export function sanitizeStoredParamSchema(raw: unknown): ParamSchemaOut {
  if (!isPlainObject(raw)) return {};

  const out: ParamSchemaOut = {};
  let count = 0;

  for (const [key, rawEntry] of Object.entries(raw)) {
    if (count >= MAX_PARAMS) break;
    if (key.length > MAX_KEY_LENGTH || !KEY_RE.test(key)) continue;
    if (RESERVED_KEYS.has(key.toLowerCase())) continue;
    if (!isPlainObject(rawEntry)) continue;

    const label = sanitizeStoredLabel(rawEntry.label, key);

    if (rawEntry.type === 'number') {
      const min = Number(rawEntry.min);
      const max = Number(rawEntry.max);
      const def = Number(rawEntry.default);
      if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(def)) continue;
      if (min >= max || def < min || def > max) continue;
      const stepRaw = Number(rawEntry.step);
      const step = Number.isFinite(stepRaw) && stepRaw > 0 ? stepRaw : undefined;
      out[key] = { type: 'number', label, default: def, min, max, ...(step !== undefined ? { step } : {}) };
      count++;
    } else if (rawEntry.type === 'boolean') {
      out[key] = { type: 'boolean', label, default: rawEntry.default === true };
      count++;
    } else if (rawEntry.type === 'color') {
      const def = typeof rawEntry.default === 'string' ? rawEntry.default.trim() : '';
      if (!def || !COLOR_RE.test(def) || def.length > 32) continue;
      out[key] = { type: 'color', label, default: def };
      count++;
    } else if (rawEntry.type === 'text') {
      const def = typeof rawEntry.default === 'string' ? rawEntry.default.slice(0, MAX_TEXT_DEFAULT_LENGTH) : '';
      out[key] = { type: 'text', label, default: def };
      count++;
    } else if (rawEntry.type === 'image') {
      out[key] = { type: 'image', label, default: null };
      count++;
    }
    // Unknown/unsupported type -> entry silently dropped.
  }

  return out;
}
