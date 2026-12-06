import { ClassroomError } from './errors';
import { logWarn } from './log';
import { t } from '~/lib/i18n/t';

/*
 * In-memory sliding-window limits (NFR-01). A restart resets them, which is
 * acceptable for a single small server.
 *
 * Login and join: the secret is checked first. Only failed attempts are
 * counted, and only failed attempts get 429 when over the limit. A correct
 * password always works, so failures of other people (a whole class behind
 * one school NAT, or an outsider who knows the room link) cannot lock anyone
 * out. Guessing stays slow: each client has its own failure bucket that is
 * checked before the password, IPv6 clients are grouped per /48 for login and
 * join, room passwords have about 27 bits and are checked with async scrypt,
 * and the admin password is long and random (BETRIEB.md).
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

  /** Remove one hit recorded at `time` (undo a reservation). */
  undo(key: string, time: number) {
    const list = this._hits.get(key);
    const index = list?.lastIndexOf(time) ?? -1;

    if (list && index >= 0) {
      list.splice(index, 1);

      if (list.length === 0) {
        this._hits.delete(key);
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
  /** Failed admin logins per client (IPv6 by /48) and for the whole server. */
  adminLoginPerIp: new SlidingWindowLimiter(5, 15 * MIN),
  adminLoginGlobal: new SlidingWindowLimiter(30, 15 * MIN),

  /** Failed joins per client (IPv6 by /48) and room: well above one class (40 people) behind one NAT. */
  joinPerIpRoom: new SlidingWindowLimiter(50, 5 * MIN),

  /** Failed joins per room from all clients. */
  joinPerRoom: new SlidingWindowLimiter(200, 5 * MIN),

  /** AI requests per participant (used by the AI gate). */
  aiPerParticipant: new SlidingWindowLimiter(30, MIN),

  /** Shares created per participant. */
  sharePerParticipant: new SlidingWindowLimiter(10, 10 * MIN),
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

/** Expand an IPv6 address to its 8 hextets, or undefined when it is not one. */
function ipv6Hextets(address: string): string[] | undefined {
  if (!address.includes(':')) {
    return undefined;
  }

  let value = address
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase();

  // Embedded IPv4 tail (e.g. ::ffff:192.0.2.1) -> two hextets.
  const v4 = value.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);

  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    value = `${value.slice(0, -v4[0].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = value.split('::');

  if (halves.length > 2) {
    return undefined;
  }

  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;

  if (missing < 0 || (halves.length === 1 && missing !== 0)) {
    return undefined;
  }

  const hextets = [...head, ...Array(missing).fill('0'), ...tail];

  if (!hextets.every((part) => /^[0-9a-f]{1,4}$/.test(part))) {
    return undefined;
  }

  return hextets.map((part) => part.replace(/^0+(?=.)/, ''));
}

/**
 * Limiter key for a client address. IPv6 clients are grouped by /64 (one
 * home or school network usually gets a whole /64), IPv4 by address.
 */
export function clientKey(ip: string | undefined): string {
  if (!ip) {
    return 'unknown';
  }

  const hextets = ipv6Hextets(ip);

  if (!hextets) {
    return ip;
  }

  // IPv4-mapped IPv6 (::ffff:a.b.c.d): use the IPv4 address.
  if (hextets.slice(0, 5).every((part) => part === '0') && hextets[5] === 'ffff') {
    const [high, low] = [parseInt(hextets[6], 16), parseInt(hextets[7], 16)];
    return [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }

  return `${hextets.slice(0, 4).join(':')}::/64`;
}

/**
 * Wider key for password guessing (admin login, room join). One end customer
 * usually gets a /56 or /48, so rotating /64s must not buy fresh attempts.
 */
export function guessClientKey(ip: string | undefined): string {
  const key = clientKey(ip);

  return key.endsWith('::/64') ? `${key.split(':').slice(0, 3).join(':')}::/48` : key;
}

/**
 * Count one failed attempt and return the wait in ms when a limit is already
 * reached (0 = still within). The first check is the client's own bucket: it
 * always counts while it is under its limit, so a full shared bucket cannot
 * give a client unlimited guesses. Shared buckets only count while under their
 * limit, so a flood cannot grow memory or extend the block.
 */
function recordFailure(checks: Array<[SlidingWindowLimiter, string]>, now: number): number {
  const wait = Math.max(0, ...checks.map(([limiter, key]) => limiter.retryAfter(key, now)));
  const [own, ...shared] = checks;

  if (own[0].retryAfter(own[1], now) === 0) {
    own[0].hit(own[1], now);
  }

  if (wait === 0) {
    for (const [limiter, key] of shared) {
      limiter.hit(key, now);
    }
  }

  return wait;
}

/**
 * Per-client pre-check, run BEFORE the password is evaluated. A client that is
 * over its own failure limit gets 429 without a password check, so it cannot
 * keep guessing (and cannot burn CPU on scrypt). The bucket only holds this
 * client's own failures, so other people are never locked out by it.
 */
function assertClientUnderLimit(limiter: SlidingWindowLimiter, key: string, event: string, now: number, room?: string) {
  const wait = limiter.retryAfter(key, now);

  if (wait > 0) {
    logWarn(event, room ? { room } : undefined);
    throw rateLimitedError(wait);
  }
}

export function assertAdminLoginClientAllowed(ip: string | undefined, now = Date.now()) {
  assertClientUnderLimit(limiters.adminLoginPerIp, guessClientKey(ip), 'admin_login_blocked', now);
}

export function assertJoinClientAllowed(ip: string | undefined, roomId: string, now = Date.now()) {
  assertClientUnderLimit(limiters.joinPerIpRoom, `${guessClientKey(ip)}|${roomId}`, 'join_blocked', now, roomId);
}

/**
 * Record a failed admin login (wrong password). Throws 429 when this client
 * or the server is over the failure limit; otherwise returns and the caller
 * answers 401. Never call it for a correct password.
 */
export function recordAdminLoginFailure(ip: string | undefined, now = Date.now()) {
  const wait = recordFailure(
    [
      [limiters.adminLoginPerIp, guessClientKey(ip)],
      [limiters.adminLoginGlobal, 'all'],
    ],
    now,
  );

  if (wait > 0) {
    logWarn('admin_login_blocked');
    throw rateLimitedError(wait);
  }
}

/**
 * Reserve one join attempt for this client and room BEFORE the (async)
 * password check. The reservation counts against the client's failure bucket
 * right away, so a burst of parallel guesses cannot all pass the pre-check
 * while scrypt runs. Throws 429 when the client is over its limit. Call the
 * returned `release` when the password was correct: only failures stay counted.
 */
export function reserveJoinAttempt(ip: string | undefined, roomId: string, now = Date.now()): () => void {
  const key = `${guessClientKey(ip)}|${roomId}`;

  assertClientUnderLimit(limiters.joinPerIpRoom, key, 'join_blocked', now, roomId);
  limiters.joinPerIpRoom.hit(key, now);

  return () => limiters.joinPerIpRoom.undo(key, now);
}

/**
 * Count a failed join (with a reservation from reserveJoinAttempt) against the
 * shared room bucket. Throws 429 when the room is over its failure limit;
 * otherwise returns and the caller answers 401.
 */
export function recordJoinRoomFailure(roomId: string, now = Date.now()) {
  const wait = limiters.joinPerRoom.consume(roomId, now);

  if (wait > 0) {
    logWarn('join_blocked', { room: roomId });
    throw rateLimitedError(wait);
  }
}

/**
 * Record a failed join (wrong password). Throws 429 when this client or the
 * room is over the failure limit; otherwise returns and the caller answers 401.
 */
export function recordJoinFailure(ip: string | undefined, roomId: string, now = Date.now()) {
  const wait = recordFailure(
    [
      [limiters.joinPerIpRoom, `${guessClientKey(ip)}|${roomId}`],
      [limiters.joinPerRoom, roomId],
    ],
    now,
  );

  if (wait > 0) {
    logWarn('join_blocked', { room: roomId });
    throw rateLimitedError(wait);
  }
}

/** Count one share for this participant; throws 429 (German) when over the limit. */
export function consumeShare(participantId: string, now = Date.now()) {
  const wait = limiters.sharePerParticipant.consume(participantId, now);

  if (wait > 0) {
    const minutes = Math.max(1, Math.ceil(wait / MIN));

    logWarn('share_rate_limited');
    throw new ClassroomError(
      429,
      'rate_limited',
      t('You have shared a lot in a short time. Please wait {minutes} min and try again.', { minutes }),
      { headers: { 'Retry-After': String(Math.ceil(wait / 1000)) } },
    );
  }
}
