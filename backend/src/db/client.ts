import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { config } from '../config.js';
import * as schema from './schema.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';

mkdirSync(dirname(config.dbPath), { recursive: true });
const sqlite = new Database(config.dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

// Run migrations inline
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Untitled',
    audio_file_name TEXT,
    audio_path TEXT,
    settings TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS render_jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    user_id TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    progress INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    output_path TEXT,
    thumbnail_path TEXT,
    settings TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    completed_at INTEGER
  );
`);

// Add new columns to projects if they don't exist yet
const projectCols = (sqlite.pragma('table_info(projects)') as Array<{ name: string }>).map(c => c.name);
if (!projectCols.includes('thumbnail_path')) {
  sqlite.exec(`ALTER TABLE projects ADD COLUMN thumbnail_path TEXT`);
}

// Add new columns to users if they don't exist yet
const userCols = (sqlite.pragma('table_info(users)') as Array<{ name: string }>).map(c => c.name);
const newUserCols: Array<[string, string]> = [
  ['email_verified', 'INTEGER NOT NULL DEFAULT 0'],
  ['verification_token', 'TEXT'],
  ['verification_token_expiry', 'INTEGER'],
  ['reset_token', 'TEXT'],
  ['reset_token_expiry', 'INTEGER'],
];
for (const [col, def] of newUserCols) {
  if (!userCols.includes(col)) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
  }
}

// Add new columns to render_jobs if they don't exist yet
const renderJobCols = (sqlite.pragma('table_info(render_jobs)') as Array<{ name: string }>).map(c => c.name);
if (!renderJobCols.includes('thumbnail_path')) {
  sqlite.exec(`ALTER TABLE render_jobs ADD COLUMN thumbnail_path TEXT`);
}
