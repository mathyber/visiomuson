import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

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
  name: text('name').notNull().default('Untitled'),
  audioFileName: text('audio_file_name'),
  audioPath: text('audio_path'),
  audioAssetId: text('audio_asset_id').references(() => userAudioAssets.id),
  thumbnailPath: text('thumbnail_path'),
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
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const renderJobs = sqliteTable('render_jobs', {
  id: text('id').primaryKey(),
  projectId: text('project_id'),
  userId: text('user_id'),
  status: text('status', { enum: ['queued', 'processing', 'done', 'error', 'cancelled'] })
    .notNull()
    .default('queued'),
  progress: integer('progress').notNull().default(0),
  retryCount: integer('retry_count').notNull().default(0),
  startedAt: integer('started_at'),
  error: text('error'),
  errorCode: text('error_code'),
  outputPath: text('output_path'),
  thumbnailPath: text('thumbnail_path'),
  estimatedOutputBytes: integer('estimated_output_bytes'),
  settings: text('settings').notNull().default('{}'),
  createdAt: integer('created_at').notNull(),
  completedAt: integer('completed_at'),
});

export const renderPolicy = sqliteTable('render_policy', {
  id: text('id').primaryKey(),
  version: integer('version').notNull(),
  data: text('data').notNull(),
  updatedAt: integer('updated_at').notNull(),
  updatedByUserId: text('updated_by_user_id'),
});

export const renderPolicyHistory = sqliteTable('render_policy_history', {
  id: text('id').primaryKey(),
  version: integer('version').notNull(),
  data: text('data').notNull(),
  createdAt: integer('created_at').notNull(),
  createdByUserId: text('created_by_user_id'),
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
  renderOutputsBytes: integer('render_outputs_bytes').notNull().default(0),
  totalBytes: integer('total_bytes').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
  recalculatedAt: integer('recalculated_at').notNull(),
});