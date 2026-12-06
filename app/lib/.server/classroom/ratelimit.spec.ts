import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassroomError } from './errors';
import {
  assertAdminLoginClientAllowed,
  assertJoinClientAllowed,
  clientKey,
  guessClientKey,
  consumeShare,
  recordAdminLoginFailure,
  recordJoinFailure,
  resetRateLimits,
  SlidingWindowLimiter,
} from './ratelimit';
import { captureError } from './test-helpers';

describe('SlidingWindowLimiter', () => {
  it('allows up to max hits per window and then reports the wait', () => {
    const limiter = new SlidingWindowLimiter(3, 1000);

    limiter.hit('k', 0);
    limiter.hit('k', 100);
    expect(limiter.retryAfter('k', 200)).toBe(0);
    limiter.hit('k', 200);
    expect(limiter.retryAfter('k', 300)).toBe(700);
    expect(limiter.retryAfter('other', 300)).toBe(0);
    expect(limiter.retryAfter('k', 1001)).toBe(0);
  });

  it('consume counts only allowed requests', () => {
    const limiter = new SlidingWindowLimiter(2, 1000);

    expect(limiter.consume('k', 0)).toBe(0);
    expect(limiter.consume('k', 1)).toBe(0);
    expect(limiter.consume('k', 2)).toBeGreaterThan(0);
    expect(limiter.consume('k', 1000)).toBe(0);
  });
});

describe('clientKey', () => {
  it('groups IPv6 by /64 and keeps IPv4 as is', () => {
    expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
    expect(clientKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:0db8:0001:0002::5')).toBe('2001:db8:1:2::/64');
    expect(clientKey('[2001:db8::1%eth0]')).toBe('2001:db8:0:0::/64');
    expect(clientKey('::ffff:198.51.100.4')).toBe('198.51.100.4');
    expect(clientKey(undefined)).toBe('unknown');
  });
});

describe('login and join limits (failures only)', () => {
  afterEach(() => {
    resetRateLimits();
    vi.restoreAllMocks();
  });

  function failAdmin(ip: string, now: number) {
    return captureError(() => recordAdminLoginFailure(ip, now)) as ClassroomError | undefined;
  }

  it('answers 429 to admin failures after 5 per client and 30 in total', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const now = 1_000_000;

    for (let i = 0; i < 5; i++) {
      expect(() => recordAdminLoginFailure('1.1.1.1', now)).not.toThrow();
    }

    const error = failAdmin('1.1.1.1', now)!;
    expect(error.statusCode).toBe(429);
    expect(error.code).toBe('rate_limited');
    expect(error.message).toBe('Zu viele Fehlversuche. Bitte warte 15 Min. und versuch es dann noch einmal.');
    expect(error.headers?.['Retry-After']).toBe('900');
    expect(() => recordAdminLoginFailure('2.2.2.2', now)).not.toThrow();

    for (let i = 0; i < 24; i++) {
      recordAdminLoginFailure(`10.0.0.${i}`, now);
    }

    expect(failAdmin('3.3.3.3', now)?.statusCode).toBe(429);
    expect(() => recordAdminLoginFailure('3.3.3.3', now + 15 * 60 * 1000 + 1)).not.toThrow();
  });

  it('counts one IPv6 /48 as one client for password guessing', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    // Rotating /64s inside one /48 (a normal customer prefix) gives no fresh attempts.
    for (let i = 1; i <= 5; i++) {
      recordAdminLoginFailure(`2001:db8:1:${i}::1`, 0);
    }

    expect(failAdmin('2001:db8:1:99::1', 0)?.statusCode).toBe(429);
    expect(() => assertAdminLoginClientAllowed('2001:db8:1:ff::1', 0)).toThrow();
    expect(() => recordAdminLoginFailure('2001:db8:2:3::1', 0)).not.toThrow();
    expect(guessClientKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1::/48');
    expect(guessClientKey('203.0.113.7')).toBe('203.0.113.7');
  });

  it('keeps counting the own failures of a client while the shared room bucket is full', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 200; i++) {
      recordJoinFailure(`10.0.${i}.1`, 'room-a', 0);
    }

    // Each failure of the new client is answered with 429 and still counted against it.
    for (let i = 0; i < 50; i++) {
      expect(captureError(() => recordJoinFailure('9.9.9.9', 'room-a', 0))).toMatchObject({ statusCode: 429 });
    }

    // Now the pre-check stops it before any password check.
    expect(() => assertJoinClientAllowed('9.9.9.9', 'room-a', 0)).toThrow();
    expect(() => assertJoinClientAllowed('8.8.8.8', 'room-a', 0)).not.toThrow();
  });

  it('lets a school NAT make 50 failed joins before 429, per room', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 50; i++) {
      expect(() => recordJoinFailure('1.1.1.1', 'room-a', 0)).not.toThrow();
    }

    expect(captureError(() => recordJoinFailure('1.1.1.1', 'room-a', 0))).toMatchObject({ statusCode: 429 });
    expect(() => recordJoinFailure('1.1.1.1', 'room-b', 0)).not.toThrow();
    expect(() => recordJoinFailure('2.2.2.2', 'room-a', 0)).not.toThrow();
  });

  it('throttles failures per room at 200 from all clients', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 200; i++) {
      recordJoinFailure(`10.0.${i}.1`, 'room-a', 0);
    }

    expect(captureError(() => recordJoinFailure('9.9.9.9', 'room-a', 0))).toMatchObject({ statusCode: 429 });
  });

  it('does not extend a block or grow memory while over the limit', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 5; i++) {
      recordAdminLoginFailure('1.1.1.1', 0);
    }

    for (let i = 0; i < 1000; i++) {
      captureError(() => recordAdminLoginFailure('1.1.1.1', 60_000));
    }

    expect(() => recordAdminLoginFailure('1.1.1.1', 15 * 60 * 1000 + 1)).not.toThrow();
  });
});

describe('share limit', () => {
  afterEach(() => {
    resetRateLimits();
    vi.restoreAllMocks();
  });

  it('allows 10 shares per participant in 10 minutes, then 429 in German', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 10; i++) {
      expect(() => consumeShare('anna', 0)).not.toThrow();
    }

    const error = captureError(() => consumeShare('anna', 0)) as ClassroomError;
    expect(error.statusCode).toBe(429);
    expect(error.message).toBe(
      'Du hast in kurzer Zeit viel geteilt. Bitte warte 10 Min. und versuch es dann noch einmal.',
    );
    expect(() => consumeShare('ben', 0)).not.toThrow();
    expect(() => consumeShare('anna', 10 * 60 * 1000 + 1)).not.toThrow();
  });
});
