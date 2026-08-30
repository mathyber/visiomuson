import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique().notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['user', 'admin'] }).notNull().default('user'),
  banPermanent: integer('ban_permanent', { mode: 'boolean' }).notNull().default(false),
  bannedUntil: integer('banned_until'),
  createdAt: integer('created_at').notNull(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  verificationToken: text('verification_token'),
  verificationTokenExpiry: integer('verification_token_expiry'),
  pendingEmail: text('pending_email'),
  pendingEmailVerificationToken: text('pending_email_verification_token'),
  pendingEmailVerificationTokenExpiry: integer('pending_email_verification_token_expiry'),
  resetToken: text('reset_token'),
  resetTokenExpiry: integer('reset_token_expiry'),
  adminBackupCodeHash: text('admin_backup_code_hash'),
  adminBackupCodeExpiry: integer('admin_backup_code_expiry'),
  adminBackupCodeRequestedAt: integer('admin_backup_code_requested_at'),
  adminBackupCodeAttempts: integer('admin_backup_code_attempts').notNull().default(0),
  adminOperationalEmails: integer('admin_operational_emails', { mode: 'boolean' }).notNull().default(true),
  // Admin-labeled "Experimental features" (adminUsersBatchPipelineAccess in frontend i18n) — kept
  // its original field/column name (predates that label) to avoid a migration for a pure rename.
  // Gates the Auto-batch tab and, as of the AI Story experiment, that tab too (see
  // frontend/src/pages/app/tabs.ts's AI_STORY_TAB_ID).
  batchPipelineEnabled: integer('batch_pipeline_enabled', { mode: 'boolean' }).notNull().default(false),
  // Was a per-user allowlist toggle (off by default, admin opted individual accounts in); now on
  // by default for everyone (see 0033_ai_effects_default_enabled.sql) — the toggle in the admin
  // panel is a revoke lever for individual accounts now, not a grant lever. The `.default(true)`
  // here only affects drizzle's own TS typing of `.values()`, not the live column's DEFAULT clause
  // (SQLite can't ALTER COLUMN that in place) — see auth/routes.ts's /register insert, the only
  // users-insert path, which sets this explicitly instead of relying on either default.
  aiEffectsEnabled: integer('ai_effects_enabled', { mode: 'boolean' }).notNull().default(true),
});

export const aiEffectGenerations = sqliteTable('ai_effect_generations', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
  kind: text('kind', { enum: ['generate', 'refine', 'story'] }).notNull(),
  // 'effect' (default, backward compatible with rows recorded before this column existed) or
  // 'processor' — see aiEffects/routes.ts's resolveGenerationTarget().
  target: text('target', { enum: ['effect', 'processor'] }).notNull().default('effect'),
  groupId: text('group_id').notNull(),
  attemptNumber: integer('attempt_number').notNull(),
  prompt: text('prompt').notNull(),
  instruction: text('instruction'),
  code: text('code'),
  paramSchema: text('param_schema'),
  // 'pending' is a short-lived placeholder-row state only — see generationLog.ts's
  // reserveGeneration()/finalizeGeneration() — normally overwritten within the same request.
  outcome: text('outcome', { enum: ['ok', 'moderation_rejected', 'generation_failed', 'validation_rejected', 'pending'] }).notNull(),
  verifyStatus: text('verify_status', { enum: ['accepted', 'rejected'] }),
  verifyReason: text('verify_reason'),
  verifyKind: text('verify_kind', { enum: ['compile', 'runtime'] }),
  // Whether a reference image was attached to this specific /generate or /refine call — the image
  // data itself is never persisted (only forwarded to the LLM provider for that one request, see
  // routes.ts/providers/openai.ts), just this fact, for admin visibility into how often the
  // feature gets used.
  hadImage: integer('had_image', { mode: 'boolean' }).notNull().default(false),
  // Which provider+model actually generated this attempt — a snapshot of aiEffects/modelCatalog.ts's
  // ModelCatalogRow.provider/.model at generation time, not a live reference to the catalog row
  // (which the admin can rename/delete later) — see aiEffects/routes.ts's chargeForAttempt(). Null
  // on rows recorded before this column existed.
  modelProvider: text('model_provider'),
  model: text('model'),
});

export const savedAiEffects = sqliteTable('saved_ai_effects', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull().default('Untitled'),
  prompt: text('prompt').notNull(),
  code: text('code').notNull(),
  paramSchema: text('param_schema').notNull().default('{}'),
  /** JSON-encoded palette suggestion the AI gave this effect at generation time (a built-in
   * palette name, or an array of hex colors) — see sanitizePalette.ts. Null when it had no
   * opinion; falls back to 'neon' downstream, same as a hand-written effect without one. */
  defaultPalette: text('default_palette'),
  /** Path to a static JPEG snapshot captured client-side at save time (see
   * captureAiEffectThumbnail.ts), used by the picker instead of running a live renderer per
   * card. Null for effects saved before this column existed — falls back to a placeholder icon,
   * never to a live render (see CLAUDE.md's picker-scaling notes). */
  thumbnailPath: text('thumbnail_path'),
  createdAt: integer('created_at').notNull(),
});

export const globalAiEffects = sqliteTable('global_ai_effects', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default('Untitled'),
  category: text('category').notNull(),
  icon: text('icon').notNull().default('✨'),
  code: text('code').notNull(),
  paramSchema: text('param_schema').notNull().default('{}'),
  defaultPalette: text('default_palette'),
  thumbnailPath: text('thumbnail_path'),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
});

/** Personal library of AI-generated post-processing ('aiCustom' chain step, `process()`) a user
 * has explicitly chosen to keep for reuse — the processor-step counterpart of `savedAiEffects`
 * above. No `defaultPalette` (a processor step has no palette field of its own to seed — see
 * `client.ts`'s `ProcessorChainFields` doc comment), but has `font` (`aiProcessorFont`'s saved
 * value, which effects don't have). */
export const savedAiProcessors = sqliteTable('saved_ai_processors', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull().default('Untitled'),
  prompt: text('prompt').notNull(),
  code: text('code').notNull(),
  paramSchema: text('param_schema').notNull().default('{}'),
  font: text('font'),
  // JSON-encoded hex color array — the "use this step's own palette" toggle's saved state (see
  // ProcessorPaletteSection.tsx). Null/false means "use the layer/project palette as usual", same
  // as an instance that never turned the toggle on.
  customPalette: text('custom_palette'),
  useCustomPalette: integer('use_custom_palette', { mode: 'boolean' }).notNull().default(false),
  thumbnailPath: text('thumbnail_path'),
  createdAt: integer('created_at').notNull(),
});

/** Admin-curated AI processors visible to every user — the processor-step counterpart of
 * `globalAiEffects`. No `category`/`icon`: unlike effects, processors aren't grouped into
 * category tabs in their picker (just "Мои"/"Встроенные" — see AddProcessorLibraryModal.tsx). */
export const globalAiProcessors = sqliteTable('global_ai_processors', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default('Untitled'),
  code: text('code').notNull(),
  paramSchema: text('param_schema').notNull().default('{}'),
  font: text('font'),
  customPalette: text('custom_palette'),
  useCustomPalette: integer('use_custom_palette', { mode: 'boolean' }).notNull().default(false),
  thumbnailPath: text('thumbnail_path'),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
});

/** One row per (user, item) starred in the visual picker — spans every pickable kind (built-in
 * 2D effect, 3D scene, spectrum style, saved/global AI effect), see kind/refId comments below. */
export const favoriteEffects = sqliteTable('favorite_effects', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  /** Which item universe `refId` is looked up in. */
  kind: text('kind', { enum: ['effect', '3d', 'spectrum', 'saved', 'global'] }).notNull(),
  /** Registry key (e.g. an EffectName) for 'effect'/'3d'/'spectrum'; row id for 'saved'/'global'. */
  refId: text('ref_id').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** User-saved custom palette, reusable across projects — same user-scoped shape as
 * favoriteEffects, plus a name and ordered color array instead of a bare kind/refId pointer. */
export const userPalettes = sqliteTable('user_palettes', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull(),
  /** JSON-encoded string[] of hex colors. */
  colors: text('colors').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const userAudioAssets = sqliteTable('user_audio_assets', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  filePath: text('file_path').notNull(),
  fileName: text('file_name').notNull(),
  byteSize: integer('byte_size').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  isDemoProject: integer('is_demo_project', { mode: 'boolean' }).notNull().default(false),
  isLayerComposition: integer('is_layer_composition', { mode: 'boolean' }).notNull().default(false),
  name: text('name').notNull().default('Untitled'),
  audioFileName: text('audio_file_name'),
  audioPath: text('audio_path'),
  audioAssetId: text('audio_asset_id').references(() => userAudioAssets.id),
  thumbnailPath: text('thumbnail_path'),
  previewClipPath: text('preview_clip_path'),
  /** Admin-controlled display order for /demo-projects and the landing preview strip — lower first, NULL sorts last. */
  demoOrder: integer('demo_order'),
  settings: text('settings').notNull().default('{}'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const layerTemplates = sqliteTable('layer_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default('Untitled'),
  sourceProjectId: text('source_project_id'),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  layers: text('layers').notNull().default('[]'),
  thumbnailPath: text('thumbnail_path'),
  previewClipPath: text('preview_clip_path'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const crossingPresets = sqliteTable('crossing_presets', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default('Untitled'),
  config: text('config').notNull().default('[]'),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const storagePolicy = sqliteTable('storage_policy', {
  id: text('id').primaryKey(),
  version: integer('version').notNull(),
  data: text('data').notNull(),
  updatedAt: integer('updated_at').notNull(),
  updatedByUserId: text('updated_by_user_id'),
});

export const storagePolicyHistory = sqliteTable('storage_policy_history', {
  id: text('id').primaryKey(),
  version: integer('version').notNull(),
  data: text('data').notNull(),
  createdAt: integer('created_at').notNull(),
  createdByUserId: text('created_by_user_id'),
});

export const userStorageStats = sqliteTable('user_storage_stats', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id),
  projectMediaBytes: integer('project_media_bytes').notNull().default(0),
  fontBytes: integer('font_bytes').notNull().default(0),
  totalBytes: integer('total_bytes').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
  recalculatedAt: integer('recalculated_at').notNull(),
});

/** Admin-curated fonts available to every user (must use an open, redistributable license). */
export const adminFonts = sqliteTable('admin_fonts', {
  id: text('id').primaryKey(),
  family: text('family').notNull(),
  label: text('label').notNull(),
  filePath: text('file_path').notNull(),
  fileName: text('file_name').notNull(),
  licenseType: text('license_type').notNull(),
  /** License text/URL parsed from the font file's own `name` table, for comparison against `licenseType`. */
  detectedLicense: text('detected_license'),
  detectedLicenseUrl: text('detected_license_url'),
  uploadedByUserId: text('uploaded_by_user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
});

/** Private, per-user fonts. Never exposed to other users or to the admin panel. */
export const userFonts = sqliteTable('user_fonts', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  family: text('family').notNull(),
  label: text('label').notNull(),
  filePath: text('file_path').notNull(),
  fileName: text('file_name').notNull(),
  byteSize: integer('byte_size').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

/**
 * Singleton admin-editable settings for the experimental AI-generated custom effects feature.
 * `id` is always 'default' (one row). `OPENAI_API_KEY`/`AI_EFFECT_MODEL` env vars remain a
 * bootstrap fallback (see `backend/src/aiEffects/settings.ts`) — this row, when populated,
 * takes priority so the key can be changed from the admin panel without a redeploy.
 */
export const aiEffectsSettings = sqliteTable('ai_effects_settings', {
  id: text('id').primaryKey(),
  openaiApiKey: text('openai_api_key'),
  /** No longer admin-editable (removed from the admin UI) — dead column, kept only so an old row
   * doesn't need a migration to drop it. aiStory (backend/src/aiStory/) now always uses
   * config.aiEffectModel directly instead of reading this. */
  model: text('model'),
  /** `reasoning_effort` to send to OpenAI models that support it (e.g. 'low', 'minimal') —
   * null/unset omits the param entirely, which is required for models that don't support it at
   * all. Only ever sent for the 'openai' provider — see aiEffects/routes.ts. */
  reasoningEffort: text('reasoning_effort'),
  /** Second provider key, alongside openaiApiKey — see aiEffects/modelCatalog.ts. */
  anthropicApiKey: text('anthropic_api_key'),
  /** Third provider key — DeepSeek's API is OpenAI-compatible (see
   * aiEffects/providers/openAiCompatible.ts), it just needs its own key. */
  deepseekApiKey: text('deepseek_api_key'),
  /** Fourth provider key — xAI Grok's API is also OpenAI-compatible (see
   * aiEffects/providers/openAiCompatible.ts), it just needs its own key. */
  grokApiKey: text('grok_api_key'),
  /** Default row id in `aiModelCatalog` (below) used when a /generate or /refine request omits
   * `modelId` — see aiEffects/routes.ts's resolveEffectModelForRequest(). Null = generation
   * unconfigured until an admin sets one. */
  effectModelId: text('effect_model_id'),
  /** Credits granted to a non-admin user at the start of each UTC day — see aiEffects/credits.ts.
   * Null = fall back to DEFAULT_DAILY_CREDIT_GRANT (admin hasn't overridden it). */
  dailyCreditGrant: integer('daily_credit_grant'),
  /** Informational $ backing per credit, shown in the admin panel only — nothing charges this yet,
   * there is no purchase flow. Null = fall back to DEFAULT_CREDIT_VALUE_USD. */
  creditValueUsd: real('credit_value_usd'),
  updatedAt: integer('updated_at'),
  updatedByUserId: text('updated_by_user_id').references(() => users.id),
});

/**
 * Admin-managed catalog of AI models available for AI-effect/AI-processor generation
 * (aiEffects/modelCatalog.ts) — admin freely types in any provider+model, sets its own credit
 * price, and toggles `enabledForUsers` to control what end users can pick at generation time.
 * `enabledForUsers = false` rows are still valid admin-side (settable as the default, editable)
 * but `aiEffects/routes.ts`'s resolveEffectModelForRequest() is the only place a client-supplied
 * `modelId` is turned into an actual provider+model, and it only ever accepts enabled rows —
 * that's the whole security boundary for this feature, not anything client-side.
 */
export const aiModelCatalog = sqliteTable('ai_model_catalog', {
  id: text('id').primaryKey(),
  /** 'openai' | 'anthropic' — see aiEffects/providers/registry.ts's resolveProvider(). */
  provider: text('provider').notNull(),
  /** Raw model id sent to that provider's own API — free text, admin's responsibility to get right. */
  model: text('model').notNull(),
  /** Admin-facing (and, for enabled rows, user-facing) display name. */
  label: text('label').notNull(),
  /** Credits consumed per /generate or /refine attempt billed to this model — see credits.ts. */
  creditCost: integer('credit_cost').notNull().default(1),
  enabledForUsers: integer('enabled_for_users', { mode: 'boolean' }).notNull().default(false),
  /** Whether this model accepts an attached reference image — not every model does (e.g.
   * DeepSeek's regular deepseek-v4-flash/-pro are text-only and 400 on an image part; only the
   * separate deepseek-v4-flash-vision-exp accepts one). Defaults true since OpenAI/Anthropic
   * models generally do — admin unchecks it for a text-only model. Enforced in
   * aiEffects/routes.ts (rejects an attached image before charging, rather than letting the
   * provider 400) and used client-side to hide the attach-image button for that model. */
  supportsImage: integer('supports_image', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * Per-user daily balance for the AI-effects credit system (aiEffects/credits.ts) — a
 * non-purchasable internal currency that caps how many /generate or /refine calls a user gets per
 * day. `balance` resets to the current dailyCreditGrant lazily, on first use each UTC day (see
 * credits.ts's resolveRow()) — never accumulates across days.
 *
 * `bonusBalance` is a separate, non-expiring balance an admin can grant/revoke directly (see
 * adjustBonusCredits() in credits.ts) — a scaffold for a future paid top-up flow. It never resets
 * with the daily balance and is only spent once `balance` hits 0 for the day (consumeCredit()).
 */
export const userAiCredits = sqliteTable('user_ai_credits', {
  userId: text('user_id').primaryKey().references(() => users.id),
  balance: integer('balance').notNull(),
  lastGrantDate: text('last_grant_date').notNull(),
  bonusBalance: integer('bonus_balance').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
});

/** Admin-authored informational notices shown to every visitor (see CLAUDE.md-adjacent
 * `frontend/src/components/SiteNotices.tsx`) until each user individually dismisses them —
 * tracked per-user in `announcementDismissals`, not a single global "seen" flag. */
export const announcements = sqliteTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull().default(''),
  message: text('message').notNull(),
  // Optional RU translation; falls back to title/message when absent or when the viewer's UI
  // language isn't RU. See frontend/src/components/SiteNotices.tsx for the resolution logic.
  titleRu: text('title_ru'),
  messageRu: text('message_ru'),
  severity: text('severity', { enum: ['info', 'warning', 'critical'] }).notNull().default('info'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** One row per (user, announcement) the user has closed — presence of a row means "never show
 * this one to this user again". Anonymous/logged-out dismissals are tracked client-side only
 * (localStorage), since there is no user id to key a server-side row on. */
export const announcementDismissals = sqliteTable('announcement_dismissals', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  announcementId: text('announcement_id')
    .notNull()
    .references(() => announcements.id),
  dismissedAt: integer('dismissed_at').notNull(),
});

/** Deduplicated client-side error reports (window.onerror / unhandledrejection / React boundary), admin-visible only. */
export const clientErrors = sqliteTable('client_errors', {
  id: text('id').primaryKey(),
  /** Hash of message + top stack frames, used to collapse repeat occurrences into one row. */
  fingerprint: text('fingerprint').notNull().unique(),
  message: text('message').notNull(),
  stack: text('stack'),
  source: text('source', { enum: ['window_error', 'unhandled_rejection', 'react_boundary'] }).notNull(),
  url: text('url').notNull(),
  userAgent: text('user_agent').notNull(),
  userId: text('user_id').references(() => users.id),
  occurrenceCount: integer('occurrence_count').notNull().default(1),
  firstSeenAt: integer('first_seen_at').notNull(),
  lastSeenAt: integer('last_seen_at').notNull(),
  resolved: integer('resolved', { mode: 'boolean' }).notNull().default(false),
});
