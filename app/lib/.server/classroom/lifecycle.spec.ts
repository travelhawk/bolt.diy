import { describe, expect, it, vi } from 'vitest';
import { getGlobalMonthSpend, recordUsage } from './budget';
import { closeDb, getDb } from './db';
import { LIFECYCLE_INTERVAL_MS, purgeExpiredRooms } from './lifecycle';
import { createRoom, getRoom, joinAsLeader } from './rooms';
import { createShare, getShare } from './shares';
import { roomInput, useClassroomTestEnv } from './test-helpers';

const DAY = 24 * 60 * 60 * 1000;

describe('room lifecycle (FR-05)', () => {
  useClassroomTestEnv({ RETENTION_DAYS: '30' });

  it('deletes rooms 30 days after their effective close time, with all data', () => {
    const now = Date.now();
    const { room } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);

    const share = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 't',
      files: { 'a.txt': { content: 'a', isBinary: false } },
      maxBytes: 1000,
    });
    recordUsage({
      roomId: room.id,
      participantId: participant.id,
      model: 'm',
      kind: 'chat',
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 0.3,
      costSource: 'gateway',
      status: 'ok',
    });

    const closedAt = now - 10 * DAY;
    getDb().prepare('UPDATE rooms SET closed_at = ? WHERE id = ?').run(closedAt, room.id);

    expect(purgeExpiredRooms(getDb(), closedAt + 30 * DAY - 1)).toBe(0);
    expect(getShare(share.id)).not.toBeNull();

    expect(purgeExpiredRooms(getDb(), closedAt + 30 * DAY + 1)).toBe(1);
    expect(getRoom(room.id)).toBeUndefined();
    expect(getShare(share.id)).toBeNull();
    expect((getDb().prepare('SELECT COUNT(*) AS n FROM usage').get() as { n: number }).n).toBe(0);
    expect(getGlobalMonthSpend()).toBeCloseTo(0.3);
  });

  it('uses the end date when the room was never closed by hand', () => {
    const { room } = createRoom(roomInput());
    const endsAt = room.ends_at;

    expect(purgeExpiredRooms(getDb(), endsAt + 29 * DAY)).toBe(0);
    expect(purgeExpiredRooms(getDb(), endsAt + 31 * DAY)).toBe(1);
  });

  it('keeps active rooms', () => {
    createRoom(roomInput({ endsAt: Date.now() + 365 * DAY }));
    expect(purgeExpiredRooms(getDb())).toBe(0);
  });

  it('runs on first DB use and every 15 minutes without keeping the process alive', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    closeDb();
    getDb();

    const call = setIntervalSpy.mock.calls.find(([, ms]) => ms === LIFECYCLE_INTERVAL_MS);
    expect(call).toBeDefined();

    const timer = setIntervalSpy.mock.results[setIntervalSpy.mock.calls.indexOf(call!)].value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
  });
});
