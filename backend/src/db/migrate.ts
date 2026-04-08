import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname } from 'path';
import { config } from '../config.js';
import { applySqlMigrations } from './migrations.js';

mkdirSync(dirname(config.dbPath), { recursive: true });
const sqlite = new Database(config.dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

const { applied, alreadyApplied } = applySqlMigrations(sqlite);
sqlite.close();

console.log(`[migrate] applied: ${applied.length}`);
if (applied.length > 0) {
  for (const name of applied) console.log(`  + ${name}`);
}
console.log(`[migrate] already applied: ${alreadyApplied.length}`);
