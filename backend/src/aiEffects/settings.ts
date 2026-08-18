import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { aiEffectsSettings } from '../db/schema.js';
import { config } from '../config.js';

const SETTINGS_ID = 'default';

export interface ResolvedAiEffectsSettings {
  openaiApiKey: string | null;
  model: string;
  /** True when the effective apiKey/model came from OPENAI_API_KEY/AI_EFFECT_MODEL rather than an admin override. */
  usingEnvFallback: boolean;
  /** `reasoning_effort` to send, or null to omit the param — no env fallback, admin-only. */
  reasoningEffort: string | null;
}

function getRow() {
  return db.select().from(aiEffectsSettings).where(eq(aiEffectsSettings.id, SETTINGS_ID)).get();
}

/** Effective settings for actually calling the provider — DB override takes priority over env. */
export function getAiEffectsSettings(): ResolvedAiEffectsSettings {
  const row = getRow();
  const openaiApiKey = row?.openaiApiKey || config.openaiApiKey || null;
  const usingEnvFallback = !row?.openaiApiKey;
  return {
    openaiApiKey,
    model: row?.model || config.aiEffectModel,
    usingEnvFallback,
    reasoningEffort: row?.reasoningEffort || null,
  };
}

export interface AiEffectsSettingsSummary {
  configured: boolean;
  keyPreview: string | null;
  model: string;
  usingEnvFallback: boolean;
  reasoningEffort: string | null;
}

function maskKey(key: string): string {
  return key.length <= 4 ? '••••' : `••••${key.slice(-4)}`;
}

/** Admin-facing summary — never returns the actual key, only whether one is set and its last 4 chars. */
export function getAiEffectsSettingsSummary(): AiEffectsSettingsSummary {
  const resolved = getAiEffectsSettings();
  return {
    configured: Boolean(resolved.openaiApiKey),
    keyPreview: resolved.openaiApiKey ? maskKey(resolved.openaiApiKey) : null,
    model: resolved.model,
    usingEnvFallback: resolved.usingEnvFallback,
    reasoningEffort: resolved.reasoningEffort,
  };
}

/**
 * `apiKey`: undefined = leave unchanged, null = clear the DB override (falls back to env),
 * non-empty string = set. `model`: undefined = leave unchanged, string = set.
 * `reasoningEffort`: undefined = leave unchanged, null = clear (param omitted from requests),
 * non-empty string = set.
 */
export function updateAiEffectsSettings(
  patch: { apiKey?: string | null; model?: string; reasoningEffort?: string | null },
  updatedByUserId: string,
): AiEffectsSettingsSummary {
  const existing = getRow();
  const nextApiKey = patch.apiKey === undefined ? existing?.openaiApiKey ?? null : patch.apiKey;
  const nextModel = patch.model === undefined ? existing?.model ?? null : patch.model;
  const nextReasoningEffort = patch.reasoningEffort === undefined ? existing?.reasoningEffort ?? null : patch.reasoningEffort;

  const values = {
    id: SETTINGS_ID,
    openaiApiKey: nextApiKey,
    model: nextModel,
    reasoningEffort: nextReasoningEffort,
    updatedAt: Date.now(),
    updatedByUserId,
  };

  if (existing) {
    db.update(aiEffectsSettings).set(values).where(eq(aiEffectsSettings.id, SETTINGS_ID)).run();
  } else {
    db.insert(aiEffectsSettings).values(values).run();
  }

  return getAiEffectsSettingsSummary();
}
