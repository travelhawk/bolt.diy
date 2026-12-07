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

/** Smallest byte sequences that pass the magic-byte check (FR-17). */
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]);
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
export const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38]);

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
