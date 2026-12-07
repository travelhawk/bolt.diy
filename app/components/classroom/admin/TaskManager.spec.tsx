import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskManager } from './TaskManager';
import { TASK_LIMITS } from '~/lib/classroom/tasks';
import type { AdminTask } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-toastify', () => ({ toast: { success: toastSuccess, error: toastError, info: vi.fn() } }));

function adminTask(id: string, overrides: Partial<AdminTask> = {}): AdminTask {
  return {
    id,
    roomId: 'room-1',
    position: 1,
    title: id,
    body: `Text zu ${id}`,
    status: 'draft',
    startReleased: false,
    releasedAt: null,
    createdAt: 1,
    updatedAt: 1,
    images: [],
    shareCount: 0,
    ...overrides,
  };
}

const LIST_URL = '/api/classroom/admin/rooms/room-1/tasks';

describe('TaskManager (admin tasks tab, FR-17)', () => {
  let tasks: AdminTask[];
  let failList: boolean;
  let fetchMock: ReturnType<typeof vi.fn>;

  const calls = () =>
    fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? 'GET'} ${String(url)}`);

  beforeEach(() => {
    setLocale('de');
    toastSuccess.mockClear();
    toastError.mockClear();
    failList = false;
    tasks = [adminTask('Quiz', { position: 1 }), adminTask('Wetter-App', { position: 2 })];

    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url === LIST_URL && method === 'GET') {
        if (failList) {
          return Response.json({ error: true, code: 'server_error', message: 'Serverfehler.' }, { status: 500 });
        }

        const current = tasks.filter((task) => task.status === 'released').at(-1) ?? null;

        return Response.json({ tasks, currentTask: current, marker: 'room-1.1' });
      }

      const match = /^\/api\/classroom\/admin\/tasks\/([^/]+)(?:\/(release|withdraw))?$/.exec(url);
      const target = match && tasks.find((task) => task.id === decodeURIComponent(match[1]));

      if (target && match[2] === 'release' && method === 'POST') {
        target.status = 'released';
        target.releasedAt = 10;

        return Response.json({ task: target });
      }

      if (target && match[2] === 'withdraw' && method === 'POST') {
        target.status = 'draft';
        return Response.json({ task: target });
      }

      if (target && !match[2] && method === 'DELETE') {
        tasks = tasks.filter((task) => task !== target);
        return Response.json({ ok: true });
      }

      return Response.json({ error: true, code: 'not_found', message: 'Nicht gefunden.' }, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function card(title: string) {
    return screen.getByRole('heading', { name: title }).closest('li') as HTMLElement;
  }

  it('releases and withdraws a task, then reloads the list', async () => {
    render(<TaskManager roomId="room-1" />);

    expect(await screen.findByRole('heading', { name: 'Quiz' })).toBeInTheDocument();
    expect(within(card('Quiz')).getByText('Entwurf')).toBeInTheDocument();

    fireEvent.click(within(card('Quiz')).getByRole('button', { name: 'Freigeben' }));
    await waitFor(() => expect(within(card('Quiz')).getByText('Freigegeben')).toBeInTheDocument());
    expect(within(card('Quiz')).getByText('Aktuell')).toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalledWith('Aufgabe freigegeben');
    expect(calls()).toEqual([`GET ${LIST_URL}`, 'POST /api/classroom/admin/tasks/Quiz/release', `GET ${LIST_URL}`]);

    fireEvent.click(within(card('Quiz')).getByRole('button', { name: 'Zurückziehen' }));
    await waitFor(() => expect(within(card('Quiz')).getByText('Entwurf')).toBeInTheDocument());
    expect(toastSuccess).toHaveBeenLastCalledWith('Aufgabe zurückgezogen');
    expect(calls().slice(3)).toEqual(['POST /api/classroom/admin/tasks/Quiz/withdraw', `GET ${LIST_URL}`]);
  });

  it('deletes a task after confirmation and reloads the list', async () => {
    render(<TaskManager roomId="room-1" />);
    await screen.findByRole('heading', { name: 'Wetter-App' });

    fireEvent.click(screen.getByRole('button', { name: 'Wetter-App löschen' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Aufgabe löschen?')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Wetter-App' })).not.toBeInTheDocument());
    expect(toastSuccess).toHaveBeenCalledWith('Aufgabe gelöscht');
    expect(calls().slice(1)).toEqual(['DELETE /api/classroom/admin/tasks/Wetter-App', `GET ${LIST_URL}`]);
  });

  it('shows the German server error when an action fails and keeps the list', async () => {
    render(<TaskManager roomId="room-1" />);
    await screen.findByRole('heading', { name: 'Quiz' });

    tasks = tasks.map((task) => ({ ...task, id: `${task.id}-gone` }));
    fireEvent.click(within(card('Quiz')).getByRole('button', { name: 'Freigeben' }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Nicht gefunden.'));
    expect(screen.getByRole('heading', { name: 'Quiz' })).toBeInTheDocument();
  });

  it('disables "Neue Aufgabe" at the task limit', async () => {
    tasks = Array.from({ length: TASK_LIMITS.tasksPerRoom }, (_, index) => adminTask(`Aufgabe-${index + 1}`));
    render(<TaskManager roomId="room-1" />);

    await screen.findByRole('heading', { name: 'Aufgabe-1' });
    expect(screen.getByRole('button', { name: /Neue Aufgabe/ })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Ein Raum kann höchstens 20 Aufgaben haben.');
  });

  it('shows the empty state and an error with retry', async () => {
    failList = true;
    render(<TaskManager roomId="room-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Serverfehler.');

    failList = false;
    tasks = [];
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));

    expect(
      await screen.findByText('Noch keine Aufgaben. Bereite sie hier vor und gib sie später frei.'),
    ).toBeInTheDocument();
  });
});
