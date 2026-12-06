import { describe, expect, it } from 'vitest';
import {
  assertBudgetAvailable,
  getBudgetStatus,
  getGlobalMonthSpend,
  getRoomUsage,
  monthKey,
  recordUsage,
  type UsageRecord,
} from './budget';
import { getDb } from './db';
import { ClassroomError } from './errors';
import { createRoom, deleteRoom, upsertParticipant } from './rooms';
import { captureError, roomInput, useClassroomTestEnv } from './test-helpers';

function usage(roomId: string, participantId: string, costUsd: number, extra: Partial<UsageRecord> = {}): UsageRecord {
  return {
    roomId,
    participantId,
    model: 'anthropic/claude-sonnet-4.5',
    kind: 'chat',
    inputTokens: 1000,
    outputTokens: 500,
    costUsd,
    costSource: 'gateway',
    status: 'ok',
    ...extra,
  };
}

function setup(budget: { total?: number; person?: number } = {}) {
  const { room } = createRoom(roomInput({ budgetTotalUsd: budget.total ?? 3, budgetPersonUsd: budget.person ?? 2 }));
  const anna = upsertParticipant(room.id, 'Anna', 'anna');
  const ben = upsertParticipant(room.id, 'Ben', 'ben');

  return { room, anna, ben };
}

describe('classroom budget', () => {
  useClassroomTestEnv({ MONTHLY_BUDGET_USD: '10' });

  it('uses the UTC calendar month as key', () => {
    expect(monthKey(Date.UTC(2026, 11, 31, 23, 59))).toBe('2026-12');
    expect(monthKey(Date.UTC(2027, 0, 1, 0, 0))).toBe('2027-01');
  });

  it('reports spent, limit and remaining per person, room and month', () => {
    const { room, anna, ben } = setup();
    recordUsage(usage(room.id, anna.id, 0.5));
    recordUsage(usage(room.id, ben.id, 0.25));

    const status = getBudgetStatus(anna.id)!;

    expect(status.person).toEqual({ spent: 0.5, limit: 2, remaining: 1.5 });
    expect(status.room.spent).toBeCloseTo(0.75);
    expect(status.room.remaining).toBeCloseTo(2.25);
    expect(status.global.spent).toBeCloseTo(0.75);
    expect(status.global.limit).toBe(10);
    expect(status.effectiveRemaining).toBeCloseTo(1.5);
    expect(status.blockedBy).toBeNull();
  });

  it('blocks in the order person, room, global (FR-09)', () => {
    const { room, anna, ben } = setup({ total: 3, person: 2 });

    recordUsage(usage(room.id, anna.id, 2));
    expect(getBudgetStatus(anna.id)?.blockedBy).toBe('person');
    expect(getBudgetStatus(ben.id)?.blockedBy).toBeNull();

    recordUsage(usage(room.id, ben.id, 1));
    expect(getBudgetStatus(ben.id)?.blockedBy).toBe('room');
    expect(getBudgetStatus(anna.id)?.blockedBy).toBe('person');

    const other = createRoom(roomInput({ budgetTotalUsd: 100, budgetPersonUsd: 50 })).room;
    const cara = upsertParticipant(other.id, 'Cara', 'cara');
    expect(getBudgetStatus(cara.id)?.blockedBy).toBeNull();

    recordUsage(usage(other.id, cara.id, 7));
    expect(getBudgetStatus(cara.id)?.blockedBy).toBe('global');
    expect(() => assertBudgetAvailable(cara.id)).toThrow(ClassroomError);

    const error = captureError(() => assertBudgetAvailable(anna.id)) as ClassroomError;
    expect(error.statusCode).toBe(402);
    expect(error.code).toBe('budget_person');
    expect(error.message).toBe('Dein Budget ist aufgebraucht.');
  });

  it('increments the monthly aggregate and keeps it after the room is deleted', () => {
    const { room, anna } = setup();
    recordUsage(usage(room.id, anna.id, 0.4));
    recordUsage(usage(room.id, anna.id, 0.1, { status: 'aborted', costSource: 'estimate' }));

    expect(getGlobalMonthSpend()).toBeCloseTo(0.5);

    deleteRoom(room.id);

    expect((getDb().prepare('SELECT COUNT(*) AS n FROM usage').get() as { n: number }).n).toBe(0);
    expect(getGlobalMonthSpend()).toBeCloseTo(0.5);
    expect(getBudgetStatus(anna.id)).toBeNull();
  });

  it('still counts usage that finishes after its room was deleted (NULL ids, no FK error)', () => {
    const { room, anna } = setup();
    recordUsage(usage(room.id, anna.id, 0.3));
    deleteRoom(room.id);

    expect(() => recordUsage(usage(room.id, anna.id, 0.7))).not.toThrow();

    expect(getGlobalMonthSpend()).toBeCloseTo(1);

    const rows = getDb().prepare('SELECT room_id, participant_id, cost_usd FROM usage').all();
    expect(rows).toEqual([{ room_id: null, participant_id: null, cost_usd: 0.7 }]);
  });

  it('keeps the room id when only the participant was removed', () => {
    const { room, anna } = setup();
    getDb().prepare('DELETE FROM participants WHERE id = ?').run(anna.id);

    recordUsage(usage(room.id, anna.id, 0.2));

    expect(getGlobalMonthSpend()).toBeCloseTo(0.2);
    expect(getRoomUsage(room.id).room).toMatchObject({ requests: 1, costUsd: 0.2 });
    expect(getDb().prepare('SELECT participant_id FROM usage').get()).toEqual({ participant_id: null });
  });

  it('books usage into the month of its timestamp', () => {
    const { room, anna } = setup();
    const lastMonth = Date.UTC(2026, 10, 15);
    recordUsage(usage(room.id, anna.id, 1, { createdAt: lastMonth }));

    expect(getGlobalMonthSpend(lastMonth)).toBe(1);
    expect(getGlobalMonthSpend(Date.UTC(2026, 11, 2))).toBe(0);
  });

  it('ignores negative or invalid costs and token counts', () => {
    const { room, anna } = setup();
    recordUsage(usage(room.id, anna.id, -5, { inputTokens: Number.NaN, outputTokens: -1 }));

    expect(getBudgetStatus(anna.id)?.person.spent).toBe(0);
    expect(getRoomUsage(room.id).room).toMatchObject({ requests: 1, costUsd: 0, inputTokens: 0, outputTokens: 0 });
  });

  it('sums per person equal to the room total (FR-14)', () => {
    const { room, anna, ben } = setup({ total: 100, person: 50 });
    const costs = [0.1, 0.2, 0.3, 0.05, 1.25, 0.0001];
    costs.forEach((cost, index) => recordUsage(usage(room.id, index % 2 ? anna.id : ben.id, cost)));

    const report = getRoomUsage(room.id);
    const personSum = report.participants.reduce((sum, person) => sum + person.costUsd, 0);
    const personRequests = report.participants.reduce((sum, person) => sum + person.requests, 0);

    expect(report.room.requests).toBe(costs.length);
    expect(personRequests).toBe(report.room.requests);
    expect(personSum).toBeCloseTo(report.room.costUsd, 10);
    expect(report.participants.map((person) => person.name).sort()).toEqual(['Anna', 'Ben']);
  });
});
