import type { ParticipantSession } from './classroom-chat';
import type { BudgetStatus } from '~/lib/classroom/types';

/* Test-only fixtures for participant UI specs. Not imported by application code. */

export function budget(overrides: { remaining?: number; limit?: number; blockedBy?: BudgetStatus['blockedBy'] } = {}) {
  const limit = overrides.limit ?? 2;
  const remaining = overrides.remaining ?? limit;

  return {
    person: { spent: limit - remaining, limit, remaining },
    room: { spent: 0, limit: 20, remaining: 20 },
    global: { spent: 0, limit: 50, remaining: 50 },
    effectiveRemaining: remaining,
    blockedBy: overrides.blockedBy ?? null,
  } satisfies BudgetStatus;
}

export function participantSession(overrides: Partial<ParticipantSession['room']> = {}, budgetStatus = budget()) {
  return {
    mode: 'participant',
    isAdmin: false,
    room: {
      id: 'room-1',
      slug: 'code-night',
      name: 'Code Night',
      models: [
        { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet', description: 'stark', supportsImages: true },
        { id: 'google/gemini-flash', label: 'Gemini Flash', description: 'schnell und günstig', supportsImages: false },
      ],
      defaultModel: 'anthropic/claude-sonnet-4.5',
      endsAt: Date.now() + 60 * 60 * 1000,
      status: 'active',
      ...overrides,
    },
    participant: { id: 'p-1', name: 'Anna' },
    budget: budgetStatus,
  } satisfies ParticipantSession;
}
