import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { config } from '../config.js';
import * as schema from './schema.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { applySqlMigrations } from './migrations.js';

mkdirSync(dirname(config.dbPath), { recursive: true });
const sqlite = new Database(config.dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

applySqlMigrations(sqlite);

export const db = drizzle(sqlite, { schema });
