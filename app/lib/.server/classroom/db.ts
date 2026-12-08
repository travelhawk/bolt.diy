import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { getClassroomConfig } from './config';
import { startLifecycle, stopLifecycle } from './lifecycle';
import { logEvent } from './log';

/*
 * SQLite storage via the built-in `node:sqlite` (Node 22+).
 *
 * The module is loaded lazily through `process.getBuiltinModule`, so merely
 * importing this file never touches `node:sqlite`. That keeps the Cloudflare
 * build (workerd has no sqlite) and client bundles intact.
 */

export type Db = DatabaseSync;
export type SqlValue = SQLInputValue;

type SqliteModule = typeof import('node:sqlite');

let instance: Db | undefined;
let instancePath: string | undefined;

function loadSqlite(): SqliteModule {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  const mod = getBuiltin?.('node:sqlite') as SqliteModule | undefined;

  if (!mod?.DatabaseSync) {
    throw new Error('node:sqlite is not available. Code-Raum needs Node.js 22.13 or newer.');
  }

  return mod;
}

/** Resolve the database file for the configured DATA_DIR (`:memory:` stays in memory). */
export function resolveDbPath(dataDir = getClassroomConfig().dataDir): string {
  if (dataDir === ':memory:') {
    return ':memory:';
  }

  return join(resolve(dataDir), 'coderaum.db');
}

/*
 * Migrations: index i brings the schema from user_version i to i + 1.
 * Never edit a shipped migration; append a new one.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE rooms (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    leader TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    password_enc TEXT NOT NULL,
    budget_total_usd REAL NOT NULL,
    budget_person_usd REAL NOT NULL,
    models_json TEXT NOT NULL,
    default_model TEXT NOT NULL,
    ends_at INTEGER NOT NULL,
    closed_at INTEGER,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE participants (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    UNIQUE (room_id, name_key)
  );

  CREATE TABLE usage (
    id INTEGER PRIMARY KEY,
    room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,
    participant_id TEXT REFERENCES participants(id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    kind TEXT NOT NULL,
    input_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cost_usd REAL NOT NULL DEFAULT 0,
    cost_source TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX usage_room ON usage(room_id);
  CREATE INDEX usage_participant ON usage(participant_id);
  CREATE INDEX usage_created ON usage(created_at);

  CREATE TABLE shares (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    participant_id TEXT REFERENCES participants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    files_gz BLOB NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  CREATE INDEX shares_room ON shares(room_id);

  CREATE TABLE monthly_spend (
    month TEXT PRIMARY KEY,
    cost_usd REAL NOT NULL DEFAULT 0
  );
  `,

  /*
   * v2: room tasks (FR-17). Images live as BLOBs next to the task (at most
   * 20 x 3 x 3 MB per room), so backup, restore and room deletion stay a
   * single-file affair. rooms.tasks_version is the cheap change marker for
   * participant polling.
   */
  `
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'released')),
    start_released INTEGER NOT NULL DEFAULT 0,
    released_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX tasks_room ON tasks(room_id, position);

  CREATE TABLE task_images (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    data BLOB NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX task_images_task ON task_images(task_id);

  ALTER TABLE shares ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;
  CREATE INDEX shares_task ON shares(task_id);

  ALTER TABLE rooms ADD COLUMN tasks_version INTEGER NOT NULL DEFAULT 0;
  `,

  /*
   * v3: start template per task (FR-19). A gzipped copy of a shared
   * project's files, so it survives when the share is deleted or expires.
   */
  `
  CREATE TABLE task_templates (
    task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    files_gz BLOB NOT NULL,
    size_bytes INTEGER NOT NULL,
    file_count INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX task_templates_room ON task_templates(room_id);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export function migrate(db: Db) {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number } | undefined;

  let version = Number(row?.user_version ?? 0);

  while (version < MIGRATIONS.length) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
    version++;
  }
}

/** Open (once) and return the database. Starts the cleanup timer on first use. */
export function getDb(): Db {
  const path = resolveDbPath();

  if (instance && instancePath === path) {
    return instance;
  }

  if (instance) {
    closeDb();
  }

  const sqlite = loadSqlite();

  if (path !== ':memory:') {
    mkdirSync(join(path, '..'), { recursive: true });
  }

  const db = new sqlite.DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');

  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }

  migrate(db);

  instance = db;
  instancePath = path;
  logEvent('db_open', { schema: SCHEMA_VERSION, memory: path === ':memory:' });

  startLifecycle(getDb);

  /* Lets scripts/serve.mjs close the database on SIGTERM. */
  (globalThis as { __codeRaumCloseDb?: () => void }).__codeRaumCloseDb = closeDb;

  return db;
}

/** Close the database and stop the cleanup timer (shutdown and tests). */
export function closeDb() {
  stopLifecycle();

  if (instance) {
    try {
      instance.close();
    } catch {
      // already closed
    }
  }

  instance = undefined;
  instancePath = undefined;
}

/** Run `fn` inside a write transaction. Nested calls join the outer transaction. */
export function transaction<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) {
    return fn();
  }

  db.exec('BEGIN IMMEDIATE');

  try {
    const result = fn();
    db.exec('COMMIT');

    return result;
  } catch (error) {
    if (db.isTransaction) {
      db.exec('ROLLBACK');
    }

    throw error;
  }
}

/** Quick liveness check for /api/health. */
export function checkDb(): boolean {
  try {
    const row = getDb().prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}
