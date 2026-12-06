import { ClassroomError } from './errors';
import { logWarn } from './log';
import { t } from '~/lib/i18n/t';

/*
 * In-memory sliding-window limits (NFR-01). Only failed attempts are counted
 * for login and join; a restart resets them, which is acceptable for a
 * single small server.
 */

export class SlidingWindowLimiter {
  private readonly _hits = new Map<string, number[]>();

  constructor(
    readonly max: number,
    readonly windowMs: number,
  ) {}

  private _prune(key: string, now: number): number[] {
    const list = (this._hits.get(key) ?? []).filter((time) => time > now - this.windowMs);

    if (list.length === 0) {
      this._hits.delete(key);
    } else {
      this._hits.set(key, list);
    }

    return list;
  }

  /** Milliseconds until the next attempt is allowed; 0 when allowed now. */
  retryAfter(key: string, now = Date.now()): number {
    const list = this._prune(key, now);

    if (list.length < this.max) {
      return 0;
    }

    return Math.max(1, list[list.length - this.max] + this.windowMs - now);
  }

  hit(key: string, now = Date.now()) {
    const list = this._prune(key, now);
    list.push(now);
    this._hits.set(key, list);

    if (this._hits.size > 10_000) {
      for (const storedKey of this._hits.keys()) {
        this._prune(storedKey, now);
      }
    }
  }

  /** Count one request and report whether it is within the limit. */
  consume(key: string, now = Date.now()): number {
    const wait = this.retryAfter(key, now);

    if (wait === 0) {
      this.hit(key, now);
    }

    return wait;
  }

  reset() {
    this._hits.clear();
  }
}

const MIN = 60 * 1000;

export const limiters = {
  adminLoginPerIp: new SlidingWindowLimiter(5, 15 * MIN),
  adminLoginGlobal: new SlidingWindowLimiter(30, 15 * MIN),
  joinPerIpRoom: new SlidingWindowLimiter(10, 5 * MIN),
  joinPerRoom: new SlidingWindowLimiter(60, 5 * MIN),

  /** AI requests per participant (used by the AI gate). */
  aiPerParticipant: new SlidingWindowLimiter(30, MIN),
};

export function resetRateLimits() {
  for (const limiter of Object.values(limiters)) {
    limiter.reset();
  }
}

export function rateLimitedError(waitMs: number): ClassroomError {
  const seconds = Math.ceil(waitMs / 1000);
  const minutes = Math.max(1, Math.ceil(seconds / 60));

  return new ClassroomError(
    429,
    'rate_limited',
    t('Too many failed attempts. Please wait {minutes} min and try again.', { minutes }),
    { headers: { 'Retry-After': String(seconds) } },
  );
}

function ipKey(ip: string | undefined) {
  return ip || 'unknown';
}

/** Throw 429 when admin login is currently blocked for this IP or globally. */
export function assertAdminLoginAllowed(ip: string | undefined, now = Date.now()) {
  const wait = Math.max(
    limiters.adminLoginPerIp.retryAfter(ipKey(ip), now),
    limiters.adminLoginGlobal.retryAfter('all', now),
  );

  if (wait > 0) {
    logWarn('admin_login_blocked');
    throw rateLimitedError(wait);
  }
}

export function recordAdminLoginFailure(ip: string | undefined, now = Date.now()) {
  limiters.adminLoginPerIp.hit(ipKey(ip), now);
  limiters.adminLoginGlobal.hit('all', now);
}

/** Throw 429 when joining this room is currently blocked for this IP or the room. */
export function assertJoinAllowed(ip: string | undefined, roomId: string, now = Date.now()) {
  const wait = Math.max(
    limiters.joinPerIpRoom.retryAfter(`${ipKey(ip)}|${roomId}`, now),
    limiters.joinPerRoom.retryAfter(roomId, now),
  );

  if (wait > 0) {
    logWarn('join_blocked', { room: roomId });
    throw rateLimitedError(wait);
  }
}

export function recordJoinFailure(ip: string | undefined, roomId: string, now = Date.now()) {
  limiters.joinPerIpRoom.hit(`${ipKey(ip)}|${roomId}`, now);
  limiters.joinPerRoom.hit(roomId, now);
}
