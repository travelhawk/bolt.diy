import { getClassroomConfig } from './config';
import { getDb, transaction, type Db } from './db';
import { ClassroomError } from './errors';
import { logWarn } from './log';
import type { BudgetBlocker, BudgetLine, BudgetStatus, UsageSummary } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Budget accounting (FR-09, FR-14). Spent = SUM(cost_usd) of usage rows.
 * The global monthly spend comes from the monthly_spend aggregate, which
 * survives room deletion. Check order: person -> room -> global.
 */

export type UsageKind = 'chat' | 'enhance' | 'llmcall' | 'summary' | 'context';
export type CostSource = 'gateway' | 'openrouter' | 'estimate' | 'free';
export type UsageStatus = 'ok' | 'aborted' | 'error';

export interface UsageRecord {
  roomId: string | null;
  participantId: string | null;
  model: string;
  kind: UsageKind;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costSource: CostSource;
  status: UsageStatus;
  createdAt?: number;
}

/** UTC calendar month key, e.g. `2026-12`. */
export function monthKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

function safeNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function existingId(db: Db, table: 'rooms' | 'participants', id: string | null): string | null {
  if (!id) {
    return null;
  }

  return db.prepare(`SELECT 1 AS found FROM ${table} WHERE id = ?`).get(id) ? id : null;
}

/**
 * Add the cost to the monthly aggregate, then insert one usage row.
 *
 * The monthly sum is written first in its own statement, so it counts even
 * when the room or participant was deleted while the request ran (DESIGN §2).
 * The usage row then keeps NULL for ids that no longer exist instead of
 * failing on the foreign key.
 */
export function recordUsage(record: UsageRecord): void {
  const db = getDb();
  const createdAt = record.createdAt ?? Date.now();
  const cost = safeNumber(record.costUsd);

  db.prepare(
    `INSERT INTO monthly_spend (month, cost_usd) VALUES (?, ?)
     ON CONFLICT(month) DO UPDATE SET cost_usd = cost_usd + excluded.cost_usd`,
  ).run(monthKey(createdAt), cost);

  transaction(db, () => {
    db.prepare(
      `INSERT INTO usage (room_id, participant_id, model, kind, input_tokens, output_tokens, cost_usd, cost_source, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      existingId(db, 'rooms', record.roomId),
      existingId(db, 'participants', record.participantId),
      record.model.slice(0, 200),
      record.kind,
      Math.round(safeNumber(record.inputTokens)),
      Math.round(safeNumber(record.outputTokens)),
      cost,
      record.costSource,
      record.status,
      createdAt,
    );
  });
}

function line(spent: number, limit: number): BudgetLine {
  return { spent, limit, remaining: Math.max(0, limit - spent) };
}

export function getParticipantSpend(participantId: string): number {
  const row = getDb()
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM usage WHERE participant_id = ?')
    .get(participantId) as { spent: number };

  return row.spent;
}

export function getRoomSpend(roomId: string): number {
  const row = getDb()
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM usage WHERE room_id = ?')
    .get(roomId) as {
    spent: number;
  };

  return row.spent;
}

export function getGlobalMonthSpend(now = Date.now()): number {
  const row = getDb().prepare('SELECT cost_usd FROM monthly_spend WHERE month = ?').get(monthKey(now)) as
    { cost_usd: number } | undefined;

  return row?.cost_usd ?? 0;
}

export function getGlobalBudget(now = Date.now()): BudgetLine {
  return line(getGlobalMonthSpend(now), getClassroomConfig().monthlyBudgetUsd);
}

/**
 * Budget state for a participant. Returns null when the participant or its
 * room no longer exists.
 */
export function getBudgetStatus(participantId: string, now = Date.now()): BudgetStatus | null {
  const db = getDb();

  const row = db
    .prepare(
      `SELECT p.room_id AS roomId, r.budget_person_usd AS personLimit, r.budget_total_usd AS roomLimit
       FROM participants p JOIN rooms r ON r.id = p.room_id WHERE p.id = ?`,
    )
    .get(participantId) as { roomId: string; personLimit: number; roomLimit: number } | undefined;

  if (!row) {
    return null;
  }

  const person = line(getParticipantSpend(participantId), row.personLimit);
  const room = line(getRoomSpend(row.roomId), row.roomLimit);
  const global = getGlobalBudget(now);

  let blockedBy: BudgetBlocker | null = null;

  if (person.remaining <= 0) {
    blockedBy = 'person';
  } else if (room.remaining <= 0) {
    blockedBy = 'room';
  } else if (global.remaining <= 0) {
    blockedBy = 'global';
  }

  return {
    person,
    room,
    global,
    effectiveRemaining: Math.min(person.remaining, room.remaining, global.remaining),
    blockedBy,
  };
}

/** German 402 error for a budget block (used by the AI gate). */
export function budgetError(blockedBy: BudgetBlocker): ClassroomError {
  logWarn('budget_blocked', { scope: blockedBy });

  switch (blockedBy) {
    case 'person':
      return new ClassroomError(402, 'budget_person', t('Your budget is used up.'));
    case 'room':
      return new ClassroomError(402, 'budget_room', t('The room budget is used up. Please tell the leader.'));
    default:
      return new ClassroomError(402, 'budget_global', t('The monthly budget is used up. Please tell the leader.'));
  }
}

/** Throws a 402 ClassroomError when any budget is used up; returns the status otherwise. */
export function assertBudgetAvailable(participantId: string, now = Date.now()): BudgetStatus {
  const status = getBudgetStatus(participantId, now);

  if (!status) {
    throw new ClassroomError(401, 'no_session', t('Please join a room first.'));
  }

  if (status.blockedBy) {
    throw budgetError(status.blockedBy);
  }

  return status;
}

type UsageRow = { requests: number; costUsd: number; inputTokens: number; outputTokens: number };

const SUMMARY_COLUMNS = `COUNT(u.id) AS requests, COALESCE(SUM(u.cost_usd), 0) AS costUsd,
  COALESCE(SUM(u.input_tokens), 0) AS inputTokens, COALESCE(SUM(u.output_tokens), 0) AS outputTokens`;

function toSummary(row: UsageRow | undefined): UsageSummary {
  return {
    requests: Number(row?.requests ?? 0),
    costUsd: Number(row?.costUsd ?? 0),
    inputTokens: Number(row?.inputTokens ?? 0),
    outputTokens: Number(row?.outputTokens ?? 0),
  };
}

/** Usage per room and per participant (FR-14). Participants without usage are included. */
export function getRoomUsage(roomId: string) {
  const db = getDb();

  const room = toSummary(
    db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM usage u WHERE u.room_id = ?`).get(roomId) as UsageRow,
  );

  const participants = (
    db
      .prepare(
        `SELECT p.id AS id, p.name AS name, p.last_seen_at AS lastSeenAt, p.created_at AS createdAt, ${SUMMARY_COLUMNS}
         FROM participants p LEFT JOIN usage u ON u.participant_id = p.id
         WHERE p.room_id = ?
         GROUP BY p.id
         ORDER BY costUsd DESC, p.name COLLATE NOCASE ASC`,
      )
      .all(roomId) as Array<UsageRow & { id: string; name: string; lastSeenAt: number; createdAt: number }>
  ).map((row) => ({
    id: row.id,
    name: row.name,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    ...toSummary(row),
  }));

  return { room, participants };
}
