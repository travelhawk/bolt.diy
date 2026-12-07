import type { DatabaseSync } from 'node:sqlite';
import { getClassroomConfig } from './config';
import { logError, logEvent } from './log';

/*
 * Room lifecycle (FR-05). "Closed" is computed from closed_at / ends_at, so
 * the only job here is deleting rooms RETENTION_DAYS after their effective
 * close time. Foreign keys cascade to participants, usage and shares. The
 * monthly_spend aggregate is kept, so the global monthly sum stays correct.
 */

export const LIFECYCLE_INTERVAL_MS = 15 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;

/** Delete rooms whose effective close time + retention lies in the past. Returns the count. */
export function purgeExpiredRooms(
  db: DatabaseSync,
  now = Date.now(),
  retentionDays = getClassroomConfig().retentionDays,
): number {
  const cutoff = now - retentionDays * DAY_MS;

  const result = db.prepare('DELETE FROM rooms WHERE MIN(COALESCE(closed_at, ends_at), ends_at) < ?').run(cutoff);

  const deleted = Number(result.changes);

  if (deleted > 0) {
    logEvent('rooms_purged', { count: deleted, retentionDays });
  }

  return deleted;
}

/** Run a purge now and every 15 minutes. The timer never keeps the process alive. */
export function startLifecycle(getDb: () => DatabaseSync) {
  const run = () => {
    try {
      purgeExpiredRooms(getDb());
    } catch (error) {
      logError('lifecycle_failed', error);
    }
  };

  run();

  if (timer) {
    return;
  }

  timer = setInterval(run, LIFECYCLE_INTERVAL_MS);
  timer.unref?.();
}

export function stopLifecycle() {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
}
