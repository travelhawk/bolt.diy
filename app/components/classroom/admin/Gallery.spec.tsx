import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Gallery, GALLERY_POLL_MS, presentUrl } from './Gallery';
import type { ShareSummary } from '~/lib/classroom/types';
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

/** Flush pending promises and advance fake timers inside act(). */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('Gallery', () => {
  let shares: ShareSummary[];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setLocale('de');
    vi.useFakeTimers();
    shares = [];
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (init?.method === 'DELETE') {
        shares = shares.filter((entry) => !url.endsWith(`/${entry.id}`));
        return Response.json({ ok: true });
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
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith('/api/classroom/admin/rooms/room-1/shares', expect.anything());

    shares = [FIRST];
    await advance(GALLERY_POLL_MS - 1);
    expect(screen.queryByText('Wetter-App')).not.toBeInTheDocument();

    await advance(1);
    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.getByText(/Anna · 06\.12\.2026, \d\d:\d\d/)).toBeInTheDocument();

    shares = [SECOND, FIRST];
    await advance(GALLERY_POLL_MS);
    expect(screen.getByText('Quiz')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    unmount();
    await advance(GALLERY_POLL_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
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

    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('offline');
    });
    await advance(GALLERY_POLL_MS);

    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(screen.getByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.')).toBeInTheDocument();

    await advance(GALLERY_POLL_MS);
    expect(
      screen.queryByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.'),
    ).not.toBeInTheDocument();
  });

  it('shows an error with retry when the first load fails', async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json(
        { error: true, code: 'no_admin_session', message: 'Bitte melde dich als Admin an.', statusCode: 401 },
        { status: 403 },
      ),
    );
    render(<Gallery roomId="room-1" />);
    await advance(0);

    expect(screen.getByText('Bitte melde dich als Admin an.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await advance(0);
    expect(screen.getByText('Noch keine geteilten Projekte. Neue erscheinen hier automatisch.')).toBeInTheDocument();
  });
});
