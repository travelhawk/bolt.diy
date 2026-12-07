import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BudgetBar } from './BudgetBar';
import { ClassroomHeaderBar } from './ClassroomHeaderBar';
import { getBudgetLevel, getSendBlock } from './classroom-chat';
import { budget, participantSession } from './test-fixtures';
import { classroomStore } from '~/lib/classroom/store';
import { localeStore } from '~/lib/i18n';

/* Normalise the narrow no-break space Intl puts before the currency sign. */
const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ');

describe('getBudgetLevel', () => {
  it.each([
    [2, 2, null, 'ok'],
    [0.4, 2, null, 'ok'], // exactly 20 %
    [0.39, 2, null, 'low'],
    [0.01, 2, null, 'low'],
    [0, 2, null, 'empty'],
    [1.5, 2, 'room', 'empty'],
    [-0.2, 2, null, 'empty'],
  ] as const)('remaining %s of %s (blocked by %s) -> %s', (remaining, limit, blockedBy, level) => {
    expect(getBudgetLevel(budget({ remaining, limit, blockedBy }))).toBe(level);
  });
});

describe('BudgetBar', () => {
  beforeEach(() => localeStore.set('de'));

  it('shows the remaining amount in de-DE format without a hint above 20 %', () => {
    const { container } = render(<BudgetBar budget={budget({ remaining: 1.5, limit: 2 })} />);

    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '75');
    expect(text(container)).toContain('1,50 $');
    expect(container.firstElementChild).toHaveAttribute('data-level', 'ok');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a hint under 20 %', () => {
    const { container } = render(<BudgetBar budget={budget({ remaining: 0.3, limit: 2 })} />);

    expect(container.firstElementChild).toHaveAttribute('data-level', 'low');
    expect(screen.getByRole('status')).toHaveTextContent('Dein Budget ist fast aufgebraucht.');
  });

  it.each([
    [null, 'Dein Budget ist aufgebraucht.'],
    ['room', 'Das Budget des Raums ist aufgebraucht. Sag der Leitung Bescheid.'],
    ['global', 'Das Monatsbudget ist aufgebraucht. Sag der Leitung Bescheid.'],
  ] as const)('turns red with a clear text at 0 (blocked by %s)', (blockedBy, message) => {
    const { container } = render(<BudgetBar budget={budget({ remaining: 0, limit: 2, blockedBy })} />);

    expect(container.firstElementChild).toHaveAttribute('data-level', 'empty');
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(text(container)).toContain('0,00 $');
  });
});

describe('ClassroomHeaderBar', () => {
  beforeEach(() => {
    localeStore.set('de');
    classroomStore.set(null);
  });

  it('renders nothing outside participant mode', () => {
    const { container } = render(<ClassroomHeaderBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows room, name, budget and leave button for participants', () => {
    classroomStore.set(participantSession());
    render(<ClassroomHeaderBar />);

    expect(screen.getByText('Code Night')).toBeInTheDocument();
    expect(screen.getByText('Anna')).toBeInTheDocument();
    expect(screen.getByRole('meter')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verlassen' })).toBeInTheDocument();
  });

  it('shows "Raum geschlossen" instead of the budget when the room is closed', () => {
    classroomStore.set(participantSession({ status: 'closed' }));
    render(<ClassroomHeaderBar />);

    expect(screen.getByRole('status')).toHaveTextContent('Raum geschlossen');
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
  });

  it('leaves the room and goes back to the join page', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const { leaveRoom } = await import('./ClassroomHeaderBar');
    const navigate = vi.fn();
    await leaveRoom('code-night', navigate);

    expect(fetchMock).toHaveBeenCalledWith('/api/classroom/leave', expect.objectContaining({ method: 'POST' }));
    expect(navigate).toHaveBeenCalledWith('/r/code-night');
    vi.unstubAllGlobals();
  });
});

describe('getSendBlock', () => {
  beforeEach(() => localeStore.set('de'));

  it('allows sending with budget left', () => {
    expect(getSendBlock(participantSession())).toBeNull();
    expect(getSendBlock(null)).toBeNull();
  });

  it('blocks sending when the budget is empty or the room is closed', () => {
    expect(getSendBlock(participantSession({}, budget({ remaining: 0 })))).toMatchObject({ reason: 'budget' });
    expect(getSendBlock(participantSession({ status: 'closed' }))).toMatchObject({ reason: 'room_closed' });
  });
});
