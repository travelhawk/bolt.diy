import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decryptText, encryptText, getSessionSecret } from './auth';
import { recordUsage } from './budget';
import { checkDb, closeDb, getDb, resolveDbPath, SCHEMA_VERSION, transaction } from './db';
import { createRoom, getRoom, joinAsLeader } from './rooms';
import { roomInput, useClassroomTestEnv } from './test-helpers';

describe('classroom db (in memory)', () => {
  useClassroomTestEnv();

  it('creates the schema and records the version', () => {
    const db = getDb();

    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{
        name: string;
      }>
    ).map((row) => row.name);

    expect(tables).toEqual(expect.arrayContaining(['monthly_spend', 'participants', 'rooms', 'shares', 'usage']));
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(SCHEMA_VERSION);
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
  });

  it('returns the same instance and answers health checks', () => {
    expect(getDb()).toBe(getDb());
    expect(checkDb()).toBe(true);
  });

  it('rolls back a failed transaction', () => {
    const db = getDb();

    expect(() =>
      transaction(db, () => {
        db.prepare("INSERT INTO monthly_spend (month, cost_usd) VALUES ('2026-01', 1)").run();
        throw new Error('boom');
      }),
    ).toThrow('boom');

    expect(db.prepare("SELECT * FROM monthly_spend WHERE month = '2026-01'").get()).toBeUndefined();
  });
});

describe('classroom db (on disk, NFR-05)', () => {
  let dir: string | undefined;

  afterEach(() => {
    closeDb();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();

    if (dir) {
      rmSync(dir, { recursive: true, force: true });
      dir = undefined;
    }
  });

  it('keeps rooms, usage and the session secret across a restart', () => {
    dir = mkdtempSync(join(tmpdir(), 'coderaum-'));
    vi.stubEnv('DATA_DIR', dir);
    vi.stubEnv('SESSION_SECRET', '');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    expect(resolveDbPath()).toBe(join(dir, 'coderaum.db'));

    const { room, password } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);
    recordUsage({
      roomId: room.id,
      participantId: participant.id,
      model: 'm',
      kind: 'chat',
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0.25,
      costSource: 'gateway',
      status: 'ok',
    });

    const secret = getSessionSecret().toString('base64');
    const encrypted = encryptText(password);
    expect(existsSync(join(dir, 'secret.key'))).toBe(true);

    closeDb();

    expect(getRoom(room.id)?.name).toBe('Code Night');
    expect((getDb().prepare('SELECT SUM(cost_usd) AS s FROM usage').get() as { s: number }).s).toBeCloseTo(0.25);
    expect(readFileSync(join(dir, 'secret.key'), 'utf8').trim()).toBe(secret);
    expect(decryptText(encrypted)).toBe(password);
  });
});
