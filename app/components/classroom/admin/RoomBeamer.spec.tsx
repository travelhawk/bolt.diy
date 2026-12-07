import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BEAMER_TASK_POLL_MS, RoomBeamer } from './RoomBeamer';
import type { AdminRoom, AdminTask } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

vi.mock('./RoomAccess', () => ({
  RoomQr: ({ value }: { value: string }) => <div data-testid="qr">{value}</div>,
}));

const ROOM = {
  id: 'room-1',
  slug: 'code-night',
  name: 'Code Night',
  joinUrl: 'https://kurs.example/r/code-night',
  password: 'blau-tiger-42',
  status: 'active',
} as AdminRoom;

const TASK: AdminTask = {
  id: 't-1',
  roomId: 'room-1',
  position: 1,
  title: 'Wetter-App',
  body: 'Baue eine Wetter-App.\nMit Symbolen.',
  status: 'released',
  startReleased: false,
  releasedAt: 5,
  createdAt: 1,
  updatedAt: 5,
  images: [{ id: 'img-1', url: '/api/classroom/task-images/img-1', mime: 'image/png', sizeBytes: 10 }],
  shareCount: 0,
};

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('RoomBeamer with tasks (FR-06, FR-17)', () => {
  let current: AdminTask | null;
  let version: number;

  beforeEach(() => {
    setLocale('de');
    vi.useFakeTimers();
    current = null;
    version = 1;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.endsWith('/tasks')) {
          return Response.json({ tasks: current ? [current] : [], currentTask: current, marker: `room-1.${version}` });
        }

        return Response.json({ room: ROOM });
      }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows only QR code and password without a released task, and the current task within 10 s after release', async () => {
    render(<RoomBeamer roomId="room-1" />);
    await advance(0);

    expect(screen.getByTestId('qr')).toHaveTextContent(ROOM.joinUrl);
    expect(screen.getByText('blau-tiger-42')).toBeInTheDocument();
    expect(screen.queryByText('Aktuelle Aufgabe')).not.toBeInTheDocument();

    current = TASK;
    version = 2;
    await advance(BEAMER_TASK_POLL_MS);

    const section = screen.getByRole('region', { name: 'Aktuelle Aufgabe' });
    expect(section).toHaveTextContent('Wetter-App');
    expect(screen.getByText(/Baue eine Wetter-App/).textContent).toBe('Baue eine Wetter-App.\nMit Symbolen.');
    expect(screen.getByRole('img', { name: 'Bild 1' })).toHaveAttribute('src', '/api/classroom/task-images/img-1');
    expect(screen.getByTestId('qr')).toBeInTheDocument();
    expect(screen.getByText('blau-tiger-42')).toBeInTheDocument();

    // Withdrawn: back to QR code and password only.
    current = null;
    version = 3;
    await advance(BEAMER_TASK_POLL_MS);
    expect(screen.queryByText('Aktuelle Aufgabe')).not.toBeInTheDocument();
  });
});
