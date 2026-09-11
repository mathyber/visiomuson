import type { ParamSchema } from '@shared/effects/definitions.js';

/** Remembers the last AI model the user picked, shared across every generation surface
 * (AiPromptShell's effect/processor generation, QuickCreateTab) so picking a model in one place
 * carries over to the others instead of each snapping back to models[0]/the admin default. */
export const LAST_MODEL_STORAGE_KEY = 'ai-effect-last-model-id';

export function shortLabel(text: string, max = 60): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

/** Resolves each schema param's current value: kept from `existing` if that key was already set
 * (so a "fix" that keeps a param preserves the user's tuning), otherwise the schema's default. */
export function valuesFromSchema(schema: ParamSchema, existing?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(schema)) {
    out[key] = existing && key in existing ? existing[key] : def.default;
  }
  return out;
}

/**
 * Bakes the currently tuned param values into the schema as the new defaults, so reusing a saved
 * effect/processor elsewhere looks the way it did when the user liked it enough to save — instead
 * of resetting to whatever the schema's original generation-time defaults were (see CLAUDE.md-style
 * reasoning in the "save to library" brainstorm this implements: SpectrumPresetExportSection
 * already bakes a tuned spectrum layer's values the same way). `image` params are the one
 * exception — a data URL/asset reference is tied to the project it was uploaded into and can't
 * safely travel to a different one, so those always reset to empty instead.
 */
export function bakeParamSchema(schema: ParamSchema, values: Record<string, unknown> | undefined): ParamSchema {
  const out: ParamSchema = {};
  for (const [key, def] of Object.entries(schema)) {
    const raw = values?.[key];
    if (def.type === 'number') {
      out[key] = { ...def, default: typeof raw === 'number' && Number.isFinite(raw) ? raw : def.default };
    } else if (def.type === 'boolean') {
      out[key] = { ...def, default: typeof raw === 'boolean' ? raw : def.default };
    } else if (def.type === 'color' || def.type === 'text') {
      out[key] = { ...def, default: typeof raw === 'string' ? raw : def.default };
    } else if (def.type === 'image') {
      out[key] = { ...def, default: null };
    } else {
      out[key] = def;
    }
  }
  return out;
}
