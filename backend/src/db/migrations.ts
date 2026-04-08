import type Database from 'better-sqlite3';
import { existsSync, readdirSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const MIGRATIONS_TABLE = '__schema_migrations';

function resolveMigrationsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../migrations'),
    path.resolve(here, '../../../../migrations'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  throw new Error(
    `[db:migrations] Could not locate migrations directory. Tried: ${candidates.join(', ')}`,
  );
}

function ensureMigrationsTable(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    )
  `);
}

function migrationFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));
}

function splitStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

function tableHasColumn(sqlite: Database.Database, tableName: string, columnName: string): boolean {
  const safeTable = tableName.match(/^[A-Za-z_][A-Za-z0-9_]*$/) ? tableName : null;
  if (!safeTable) {
    throw new Error(`[db:migrations] Unsafe table name in migration: ${tableName}`);
  }
  const columns = sqlite.pragma(`table_info(${safeTable})`) as Array<{ name: string }>;
  return columns.some((c) => c.name === columnName);
}

function executeStatement(sqlite: Database.Database, statement: string): void {
  const addColumnIfMissing = statement.match(
    /^ALTER\s+TABLE\s+["`]?([A-Za-z_][A-Za-z0-9_]*)["`]?\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+["`]?([A-Za-z_][A-Za-z0-9_]*)["`]?\s+(.+)$/i,
  );

  if (addColumnIfMissing) {
    const [, tableName, columnName, columnDef] = addColumnIfMissing;
    if (tableHasColumn(sqlite, tableName, columnName)) return;
    sqlite.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
    return;
  }

  sqlite.exec(statement);
}

function executeMigrationSql(sqlite: Database.Database, sql: string): void {
  for (const statement of splitStatements(sql)) {
    executeStatement(sqlite, statement);
  }
}

export function applySqlMigrations(sqlite: Database.Database): { applied: string[]; alreadyApplied: string[] } {
  const migrationsDir = resolveMigrationsDir();
  ensureMigrationsTable(sqlite);

  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  for (const fileName of migrationFiles(migrationsDir)) {
    const existing = sqlite
      .prepare(`SELECT 1 FROM ${MIGRATIONS_TABLE} WHERE id = ? LIMIT 1`)
      .get(fileName);
    if (existing) {
      alreadyApplied.push(fileName);
      continue;
    }

    const sql = readFileSync(path.join(migrationsDir, fileName), 'utf8').trim();
    if (!sql) {
      sqlite
        .prepare(`INSERT INTO ${MIGRATIONS_TABLE} (id, applied_at) VALUES (?, ?)`)
        .run(fileName, Date.now());
      applied.push(fileName);
      continue;
    }

    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const raced = sqlite
        .prepare(`SELECT 1 FROM ${MIGRATIONS_TABLE} WHERE id = ? LIMIT 1`)
        .get(fileName);
      if (!raced) {
        executeMigrationSql(sqlite, sql);
        sqlite
          .prepare(`INSERT INTO ${MIGRATIONS_TABLE} (id, applied_at) VALUES (?, ?)`)
          .run(fileName, Date.now());
        applied.push(fileName);
      } else {
        alreadyApplied.push(fileName);
      }
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw new Error(`[db:migrations] Failed at ${fileName}: ${String(err)}`);
    }
  }

  return { applied, alreadyApplied };
}
