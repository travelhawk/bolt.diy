import { afterEach, beforeEach, vi } from 'vitest';
import { closeDb } from './db';
import { clearModelCache } from './models';
import { resetRateLimits } from './ratelimit';
import type { RoomInput } from './rooms';

/*
 * Test-only helpers: a fresh in-memory database and clean limits per test.
 * Not imported by application code.
 */

export const TEST_ADMIN_PASSWORD = 'admin-test-password';

export function useClassroomTestEnv(extraEnv: Record<string, string> = {}) {
  beforeEach(() => {
    closeDb();
    vi.stubEnv('CLASSROOM_MODE', 'on');
    vi.stubEnv('DATA_DIR', ':memory:');
    vi.stubEnv('SESSION_SECRET', 'test-session-secret-with-enough-entropy');
    vi.stubEnv('ADMIN_PASSWORD', TEST_ADMIN_PASSWORD);
    vi.stubEnv('PUBLIC_URL', '');
    vi.stubEnv('TRUST_PROXY', '1');

    for (const [key, value] of Object.entries(extraEnv)) {
      vi.stubEnv(key, value);
    }

    resetRateLimits();
    clearModelCache();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    closeDb();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
}

export function roomInput(overrides: Partial<RoomInput> = {}): RoomInput {
  return {
    name: 'Code Night',
    leader: 'Michi',
    budgetTotalUsd: 20,
    budgetPersonUsd: 2,
    models: [{ id: 'anthropic/claude-sonnet-4.5', label: 'Claude', description: 'stark' }],
    defaultModel: 'anthropic/claude-sonnet-4.5',
    endsAt: Date.now() + 3 * 60 * 60 * 1000,
    ...overrides,
  };
}

/** Run `fn` and return what it throws (fails the test when nothing is thrown). */
export function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }

  throw new Error('Expected the function to throw');
}

export async function captureErrorAsync(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
  } catch (error) {
    return error;
  }

  throw new Error('Expected the function to throw');
}
