import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClassroomError } from './errors';
import {
  assertAdminLoginAllowed,
  assertJoinAllowed,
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

describe('login and join limits', () => {
  afterEach(() => {
    resetRateLimits();
    vi.restoreAllMocks();
  });

  it('blocks admin login after 5 failures per IP and 30 globally', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const now = 1_000_000;

    for (let i = 0; i < 5; i++) {
      assertAdminLoginAllowed('1.1.1.1', now);
      recordAdminLoginFailure('1.1.1.1', now);
    }

    const error = captureError(() => assertAdminLoginAllowed('1.1.1.1', now)) as ClassroomError;
    expect(error.statusCode).toBe(429);
    expect(error.code).toBe('rate_limited');
    expect(error.message).toBe('Zu viele Fehlversuche. Bitte warte 15 Min. und versuch es dann noch einmal.');
    expect(error.headers?.['Retry-After']).toBe('900');
    expect(() => assertAdminLoginAllowed('2.2.2.2', now)).not.toThrow();

    for (let i = 0; i < 25; i++) {
      recordAdminLoginFailure(`10.0.0.${i}`, now);
    }

    expect(() => assertAdminLoginAllowed('3.3.3.3', now)).toThrow();
    expect(() => assertAdminLoginAllowed('3.3.3.3', now + 15 * 60 * 1000 + 1)).not.toThrow();
  });

  it('blocks join after 10 failures per IP and room, and 60 per room', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (let i = 0; i < 10; i++) {
      recordJoinFailure('1.1.1.1', 'room-a');
    }

    expect(() => assertJoinAllowed('1.1.1.1', 'room-a')).toThrow();
    expect(() => assertJoinAllowed('1.1.1.1', 'room-b')).not.toThrow();
    expect(() => assertJoinAllowed('2.2.2.2', 'room-a')).not.toThrow();

    for (let i = 0; i < 50; i++) {
      recordJoinFailure(`10.0.${i}.1`, 'room-a');
    }

    expect(() => assertJoinAllowed('9.9.9.9', 'room-a')).toThrow();
  });
});
