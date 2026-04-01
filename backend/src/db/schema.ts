import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').unique().notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull().default('Untitled'),
  audioFileName: text('audio_file_name'),
  audioPath: text('audio_path'),
  settings: text('settings').notNull().default('{}'),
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
  error: text('error'),
  outputPath: text('output_path'),
  settings: text('settings').notNull().default('{}'),
  createdAt: integer('created_at').notNull(),
  completedAt: integer('completed_at'),
});
