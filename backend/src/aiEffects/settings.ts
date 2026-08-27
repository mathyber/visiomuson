import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { aiEffectsSettings } from '../db/schema.js';
import { config } from '../config.js';

const SETTINGS_ID = 'default';

// No env fallback for either — admin-only, same as reasoningEffort. These are cost-control knobs,
// not secrets, so a bootstrap default here (rather than requiring a DB row) is fine.
export const DEFAULT_DAILY_CREDIT_GRANT = 10;
export const DEFAULT_CREDIT_VALUE_USD = 0.02;

export interface ResolvedAiEffectsSettings {
  openaiApiKey: string | null;
  /** Second provider key — see modelCatalog.ts. Admin-only, no env fallback. */
  anthropicApiKey: string | null;
  /** Third provider key — DeepSeek. Admin-only, no env fallback. */
  deepseekApiKey: string | null;
  /** Fourth provider key — xAI Grok. Admin-only, no env fallback. */
  grokApiKey: string | null;
  /** `reasoning_effort` to send, or null to omit the param — no env fallback, admin-only. */
  reasoningEffort: string | null;
  /** Credits a non-admin user gets at the start of each UTC day — see aiEffects/credits.ts. */
  dailyCreditGrant: number;
  /** Informational $ backing per credit, admin-panel display only — see schema.ts's doc comment. */
  creditValueUsd: number;
  /** Default row id in aiModelCatalog (modelCatalog.ts) used when a /generate or /refine request
   * omits `modelId` — see aiEffects/routes.ts's resolveEffectModelForRequest(). Null = generation
   * unconfigured until an admin sets one. Independent of `model` above, which stays aiStory's own
   * OpenAI model choice. */
  effectModelId: string | null;
}

function getRow() {
  return db.select().from(aiEffectsSettings).where(eq(aiEffectsSettings.id, SETTINGS_ID)).get();
}

/** Effective settings for actually calling the provider — DB override takes priority over env. */
export function getAiEffectsSettings(): ResolvedAiEffectsSettings {
  const row = getRow();
  const openaiApiKey = row?.openaiApiKey || config.openaiApiKey || null;
  return {
    openaiApiKey,
    anthropicApiKey: row?.anthropicApiKey || null,
    deepseekApiKey: row?.deepseekApiKey || null,
    grokApiKey: row?.grokApiKey || null,
    reasoningEffort: row?.reasoningEffort || null,
    dailyCreditGrant: row?.dailyCreditGrant ?? DEFAULT_DAILY_CREDIT_GRANT,
    creditValueUsd: row?.creditValueUsd ?? DEFAULT_CREDIT_VALUE_USD,
    effectModelId: row?.effectModelId || null,
  };
}

export interface AiEffectsSettingsSummary {
  configured: boolean;
  keyPreview: string | null;
  reasoningEffort: string | null;
  dailyCreditGrant: number;
  creditValueUsd: number;
  anthropicConfigured: boolean;
  anthropicKeyPreview: string | null;
  deepseekConfigured: boolean;
  deepseekKeyPreview: string | null;
  grokConfigured: boolean;
  grokKeyPreview: string | null;
  effectModelId: string | null;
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
    reasoningEffort: resolved.reasoningEffort,
    dailyCreditGrant: resolved.dailyCreditGrant,
    creditValueUsd: resolved.creditValueUsd,
    anthropicConfigured: Boolean(resolved.anthropicApiKey),
    anthropicKeyPreview: resolved.anthropicApiKey ? maskKey(resolved.anthropicApiKey) : null,
    deepseekConfigured: Boolean(resolved.deepseekApiKey),
    deepseekKeyPreview: resolved.deepseekApiKey ? maskKey(resolved.deepseekApiKey) : null,
    grokConfigured: Boolean(resolved.grokApiKey),
    grokKeyPreview: resolved.grokApiKey ? maskKey(resolved.grokApiKey) : null,
    effectModelId: resolved.effectModelId,
  };
}

/**
 * `apiKey`: undefined = leave unchanged, null = clear the DB override (falls back to env),
 * non-empty string = set. `reasoningEffort`: undefined = leave unchanged, null = clear (param omitted from requests),
 * non-empty string = set. `dailyCreditGrant`/`creditValueUsd`: undefined = leave unchanged,
 * null = clear (falls back to the DEFAULT_* constant), number = set. `anthropicApiKey`/
 * `deepseekApiKey`/`grokApiKey`: same undefined/null/string semantics as `apiKey`, no env fallback. `effectModelId`: undefined =
 * leave unchanged, null = clear (generation becomes unconfigured until reset), string = set
 * (caller — admin/routes.ts, or the /models DELETE route when the deleted row was the default —
 * validates it's a real catalog row id before calling this, via modelCatalog.ts's getModelById).
 */
export function updateAiEffectsSettings(
  patch: {
    apiKey?: string | null;
    reasoningEffort?: string | null;
    dailyCreditGrant?: number | null;
    creditValueUsd?: number | null;
    anthropicApiKey?: string | null;
    deepseekApiKey?: string | null;
    grokApiKey?: string | null;
    effectModelId?: string | null;
  },
  updatedByUserId: string,
): AiEffectsSettingsSummary {
  const existing = getRow();
  const nextApiKey = patch.apiKey === undefined ? existing?.openaiApiKey ?? null : patch.apiKey;
  const nextReasoningEffort = patch.reasoningEffort === undefined ? existing?.reasoningEffort ?? null : patch.reasoningEffort;
  const nextDailyCreditGrant = patch.dailyCreditGrant === undefined ? existing?.dailyCreditGrant ?? null : patch.dailyCreditGrant;
  const nextCreditValueUsd = patch.creditValueUsd === undefined ? existing?.creditValueUsd ?? null : patch.creditValueUsd;
  const nextAnthropicApiKey = patch.anthropicApiKey === undefined ? existing?.anthropicApiKey ?? null : patch.anthropicApiKey;
  const nextDeepseekApiKey = patch.deepseekApiKey === undefined ? existing?.deepseekApiKey ?? null : patch.deepseekApiKey;
  const nextGrokApiKey = patch.grokApiKey === undefined ? existing?.grokApiKey ?? null : patch.grokApiKey;
  const nextEffectModelId = patch.effectModelId === undefined ? existing?.effectModelId ?? null : patch.effectModelId;

  const values = {
    id: SETTINGS_ID,
    openaiApiKey: nextApiKey,
    reasoningEffort: nextReasoningEffort,
    dailyCreditGrant: nextDailyCreditGrant,
    creditValueUsd: nextCreditValueUsd,
    anthropicApiKey: nextAnthropicApiKey,
    deepseekApiKey: nextDeepseekApiKey,
    grokApiKey: nextGrokApiKey,
    effectModelId: nextEffectModelId,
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

/** Called from aiEffects/routes.ts's DELETE /models/:id — clears the stored default pointer if
 * (and only if) it pointed at the row being deleted, so it never dangles on a since-removed
 * catalog row. No-op if the current default is something else (or unset). */
export function clearEffectModelDefaultIfMatches(id: string): void {
  const row = getRow();
  if (row?.effectModelId === id) {
    db.update(aiEffectsSettings).set({ effectModelId: null }).where(eq(aiEffectsSettings.id, SETTINGS_ID)).run();
  }
}
