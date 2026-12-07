import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filterShares, Gallery, GALLERY_POLL_MS, presentUrl } from './Gallery';
import type { AdminTask, ShareSummary } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

function share(id: string, title: string, authorName: string, createdAt: number): ShareSummary {
  return {
    id,
    title,
    authorName,
    createdAt,
    participantId: `p-${id}`,
    sizeBytes: 1200,
    url: `https://example.org/s/${id}`,
    taskId: null,
    taskTitle: null,
  };
}

const FIRST = share('aaa', 'Wetter-App', 'Anna', Date.UTC(2026, 11, 6, 13, 30));
const SECOND = share('bbb', 'Quiz', 'Ben', Date.UTC(2026, 11, 6, 13, 45));

function task(id: string, position: number, title: string): AdminTask {
  return {
    id,
    roomId: 'room-1',
    position,
    title,
    body: 'Text',
    status: 'released',
    startReleased: false,
    releasedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    images: [],
    shareCount: 0,
  };
}

type FetchHandler = (url: string, init?: RequestInit) => Promise<Response>;

/** Calls to the shares endpoint only (the gallery also loads the task names). */
function shareCalls(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls.filter(([input]) => String(input).includes('/shares'));
}

/** Flush pending promises and advance fake timers inside act(). */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('Gallery', () => {
  let shares: ShareSummary[];
  let tasks: AdminTask[];
  let nextShares: FetchHandler | undefined;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setLocale('de');
    vi.useFakeTimers();
    shares = [];
    tasks = [];
    nextShares = undefined;
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.endsWith('/tasks')) {
        return Response.json({ tasks, currentTask: null, marker: 'm' });
      }

      if (init?.method === 'DELETE') {
        shares = shares.filter((entry) => !url.endsWith(`/${entry.id}`));
        return Response.json({ ok: true });
      }

      if (nextShares) {
        const handler = nextShares;
        nextShares = undefined;

        return handler(url, init);
      }

      return Response.json({ shares });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('polls every 5 seconds and shows new shares without a reload', async () => {
    expect(GALLERY_POLL_MS).toBe(5000);

    const { unmount } = render(<Gallery roomId="room-1" />);
    await advance(0);

    expect(screen.getByText('Noch keine geteilten Projekte. Neue erscheinen hier automatisch.')).toBeInTheDocument();
    expect(shareCalls(fetchMock)).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/classroom/admin/rooms/room-1/shares', expect.anything());

    shares = [FIRST];
    await advance(GALLERY_POLL_MS - 1);
    expect(screen.queryByText('Wetter-App')).not.toBeInTheDocument();

    await advance(1);
    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.getByText(/Anna · 06\.12\.2026, \d\d:\d\d/)).toBeInTheDocument();

    shares = [SECOND, FIRST];
    await advance(GALLERY_POLL_MS);
    expect(screen.getByText('Quiz')).toBeInTheDocument();
    expect(shareCalls(fetchMock)).toHaveLength(3);

    unmount();
    await advance(GALLERY_POLL_MS * 3);
    expect(shareCalls(fetchMock)).toHaveLength(3);
  });

  it('opens a share full screen in a new tab', async () => {
    shares = [FIRST];
    render(<Gallery roomId="room-1" />);
    await advance(0);

    const link = screen.getByRole('link', { name: /Vollbild/ });
    expect(link).toHaveAttribute('href', '/s/aaa?present=1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(presentUrl('a b')).toBe('/s/a%20b?present=1');
  });

  it('deletes a share after confirmation', async () => {
    shares = [FIRST, SECOND];
    render(<Gallery roomId="room-1" />);
    await advance(0);

    fireEvent.click(screen.getByRole('button', { name: 'Wetter-App löschen' }));
    await advance(0);
    expect(screen.getByText('Geteiltes Projekt löschen?')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/admin/shares/'), expect.anything());

    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await advance(0);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/classroom/admin/shares/aaa',
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(screen.queryByText('Wetter-App')).not.toBeInTheDocument();
    expect(screen.getByText('Quiz')).toBeInTheDocument();
  });

  it('keeps the list and shows a hint when a refresh fails', async () => {
    shares = [FIRST];
    render(<Gallery roomId="room-1" />);
    await advance(0);

    nextShares = async () => {
      throw new TypeError('offline');
    };
    await advance(GALLERY_POLL_MS);

    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.getByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.')).toBeInTheDocument();

    await advance(GALLERY_POLL_MS);
    expect(
      screen.queryByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.'),
    ).not.toBeInTheDocument();
  });

  it('shows an error with retry when the first load fails', async () => {
    nextShares = async () =>
      Response.json(
        { error: true, code: 'no_admin_session', message: 'Bitte melde dich als Admin an.', statusCode: 401 },
        { status: 403 },
      );
    render(<Gallery roomId="room-1" />);
    await advance(0);

    expect(screen.getByText('Bitte melde dich als Admin an.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await advance(0);
    expect(screen.getByText('Noch keine geteilten Projekte. Neue erscheinen hier automatisch.')).toBeInTheDocument();
  });

  it('filters by task and "Ohne Aufgabe" and shows the task on each card (FR-17)', async () => {
    tasks = [task('t-1', 1, 'Begrüßung'), task('t-2', 2, 'Wetter-App bauen')];
    shares = [
      { ...SECOND, taskId: null, taskTitle: null },
      { ...FIRST, taskId: 't-2', taskTitle: 'Wetter-App bauen' },
    ];
    render(<Gallery roomId="room-1" />);
    await advance(0);

    const select = screen.getByLabelText('Aufgabe');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Alle',
      'Aufgabe 1: Begrüßung',
      'Aufgabe 2: Wetter-App bauen',
      'Ohne Aufgabe',
    ]);
    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.getByText('Quiz')).toBeInTheDocument();
    expect(screen.getByText('Wetter-App bauen', { selector: 'span' })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'task:t-2' } });
    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.queryByText('Quiz')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'none' } });
    expect(screen.queryByText('Wetter-App')).not.toBeInTheDocument();
    expect(screen.getByText('Quiz')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'task:t-1' } });
    expect(screen.getByText('Keine geteilten Projekte für diesen Filter.')).toBeInTheDocument();

    // The filter survives the next poll.
    await advance(GALLERY_POLL_MS);
    expect(select).toHaveValue('task:t-1');
  });

  it('filters shares by task id', () => {
    const list = [
      { ...FIRST, taskId: 'a', taskTitle: 'A' },
      { ...SECOND, taskId: null, taskTitle: null },
    ];

    expect(filterShares(list, 'all')).toHaveLength(2);
    expect(filterShares(list, 'none').map((entry) => entry.id)).toEqual(['bbb']);
    expect(filterShares(list, { taskId: 'a' }).map((entry) => entry.id)).toEqual(['aaa']);
  });
});
