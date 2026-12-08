import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TasksButton } from './TasksPanel';
import { resetRoomTasksForTests, TASKS_POLL_MS, TASKS_POLL_TIMEOUT_MS } from './room-tasks';
import { taskTakeoverRequest } from './task-takeover';
import type { RoomTask, RoomTaskList } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

const toastInfo = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const openTaskTemplate = vi.hoisted(() => vi.fn());

vi.mock('react-toastify', () => ({ toast: { info: toastInfo, error: toastError, success: vi.fn() } }));
vi.mock('./task-template', () => ({ openTaskTemplate, StorageBlockedError: class extends Error {} }));

function task(id: string, title: string, releasedAt: number, images: RoomTask['images'] = []): RoomTask {
  return { id, title, body: `Text zu ${title}\nZeile 2`, releasedAt, updatedAt: releasedAt, images };
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('TasksButton (participant task panel)', () => {
  let tasks: RoomTask[];
  let version: number;
  let fail: boolean;
  let fetchMock: ReturnType<typeof vi.fn>;

  const marker = () => `room-1.${version}`;

  beforeEach(() => {
    setLocale('de');
    vi.useFakeTimers();
    resetRoomTasksForTests();
    taskTakeoverRequest.set(null);
    toastInfo.mockClear();
    tasks = [];
    version = 1;
    fail = false;
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (fail) {
        return Response.json({ error: true, code: 'server_error' }, { status: 500 });
      }

      const since = new URL(String(input), 'http://x').searchParams.get('since');

      const body: RoomTaskList =
        since === marker()
          ? { changed: false, marker: marker() }
          : { changed: true, marker: marker(), tasks, currentTaskId: tasks[0]?.id ?? null };

      return Response.json(body);
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows a task released at start right after joining (panel opens once on the first visit)', async () => {
    tasks = [task('t-2', 'Wetter-App', 200), task('t-1', 'Begrüßung', 100)];
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    const panel = screen.getByRole('dialog', { name: 'Aufgaben' });

    const titles = within(panel)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(['Wetter-App', 'Begrüßung']);
    expect(within(panel).getByText('Aktuell')).toBeInTheDocument();
    expect(within(panel).getByText(/Text zu Wetter-App/).textContent).toBe('Text zu Wetter-App\nZeile 2');
    expect(fetchMock).toHaveBeenCalledWith('/api/classroom/tasks', expect.anything());
  });

  it('does not open by itself on later visits', async () => {
    localStorage.setItem('cmd.diy.tasks.seen.room-1', JSON.stringify(['t-1:100']));
    tasks = [task('t-1', 'Begrüßung', 100)];
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('classroom-tasks-badge')).not.toBeInTheDocument();
  });

  it('polls with the marker and announces a new task with a toast and a badge, without taking the focus', async () => {
    localStorage.setItem('cmd.diy.tasks.seen.room-1', '[]');
    render(
      <>
        <textarea aria-label="Chat" />
        <TasksButton roomId="room-1" />
      </>,
    );

    const chat = screen.getByLabelText('Chat');
    chat.focus();
    await advance(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('classroom-tasks-badge')).not.toBeInTheDocument();

    // Unchanged poll: sends the marker, keeps the state.
    await advance(TASKS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toBe('/api/classroom/tasks?since=room-1.1');
    expect(toastInfo).not.toHaveBeenCalled();

    // The leader releases a draft: visible on the next poll, well within 10 s.
    tasks = [task('t-1', 'Quiz bauen', 300)];
    version = 2;
    await advance(TASKS_POLL_MS);

    expect(toastInfo).toHaveBeenCalledTimes(1);
    expect(toastInfo.mock.calls[0][0]).toBe('Neue Aufgabe: Quiz bauen');
    expect(screen.getByTestId('classroom-tasks-badge')).toHaveTextContent('1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(chat);

    // Opening the panel clears the badge.
    fireEvent.click(screen.getByRole('button', { name: 'Aufgaben, 1 neu' }));
    expect(screen.getByRole('dialog', { name: 'Aufgaben' })).toBeInTheDocument();
    expect(screen.getByText('Quiz bauen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByTestId('classroom-tasks-badge')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('cmd.diy.tasks.seen.room-1') ?? '[]')).toEqual(['t-1:300']);
  });

  it('pauses while the tab is hidden', async () => {
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await advance(TASKS_POLL_MS * 2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('hands a task to the chat with "In den Chat übernehmen" and never sends anything', async () => {
    const image = { id: 'img-1', url: '/api/classroom/task-images/img-1', mime: 'image/png' as const, sizeBytes: 10 };
    tasks = [task('t-1', 'Wetter-App', 100, [image])];
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    expect(screen.getByRole('img', { name: 'Bild 1 zu Wetter-App' })).toHaveAttribute('src', image.url);

    fireEvent.click(screen.getByRole('button', { name: 'In den Chat übernehmen' }));

    expect(taskTakeoverRequest.get()?.task).toMatchObject({ id: 't-1', title: 'Wetter-App' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([url]) => String(url).startsWith('/api/classroom/tasks'))).toBe(true);
  });

  it('offers "Mit Vorlage starten" only for tasks with a template and opens the template workspace (FR-19)', async () => {
    tasks = [{ ...task('t-2', 'Wetter-App', 200), hasTemplate: true }, task('t-1', 'Begrüßung', 100)];
    openTaskTemplate.mockReset();
    toastError.mockClear();
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    const panel = screen.getByRole('dialog', { name: 'Aufgaben' });
    const buttons = within(panel).getAllByRole('button', { name: 'Mit Vorlage starten' });
    expect(buttons).toHaveLength(1);
    expect(within(panel).getAllByRole('button', { name: 'In den Chat übernehmen' })).toHaveLength(2);

    openTaskTemplate.mockRejectedValueOnce(new Error('404'));
    await act(async () => {
      fireEvent.click(buttons[0]);
    });
    expect(openTaskTemplate).toHaveBeenCalledWith(expect.objectContaining({ id: 't-2', hasTemplate: true }), 'room-1');
    expect(toastError).toHaveBeenCalledWith('Die Vorlage ließ sich nicht laden. Bitte versuch es noch einmal.');
    expect(buttons[0]).not.toBeDisabled();

    // The template itself is only loaded by the workspace helper; the panel sends nothing else.
    expect(taskTakeoverRequest.get()).toBeNull();
    expect(fetchMock.mock.calls.every(([url]) => String(url).startsWith('/api/classroom/tasks'))).toBe(true);
  });

  it('shows the empty state', async () => {
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    fireEvent.click(screen.getByRole('button', { name: 'Aufgaben' }));
    expect(screen.getByText('Noch keine Aufgaben. Neue Aufgaben der Leitung erscheinen hier.')).toBeInTheDocument();
  });

  it('shows an error with retry when the first load fails, and keeps the list when a later poll fails', async () => {
    fail = true;
    render(<TasksButton roomId="room-1" />);
    await advance(0);

    fireEvent.click(screen.getByRole('button', { name: 'Aufgaben' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Die Aufgaben ließen sich nicht laden.');

    fail = false;
    tasks = [task('t-1', 'Begrüßung', 100)];
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    await advance(0);
    expect(screen.getByText('Begrüßung')).toBeInTheDocument();

    fail = true;
    await advance(TASKS_POLL_MS);
    expect(screen.getByText('Begrüßung')).toBeInTheDocument();
    expect(screen.getByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.')).toBeInTheDocument();
  });

  it('cancels a hung poll after the timeout, shows the list as stale and keeps polling', async () => {
    tasks = [task('t-1', 'Begrüßung', 100)];

    const answer = fetchMock.getMockImplementation() as (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => Promise<Response>;

    let hang = false;

    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (!hang) {
        return answer(input, init);
      }

      // Like a half-open connection: never answers, only an abort ends it.
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    });

    render(<TasksButton roomId="room-1" />);
    await advance(0);
    expect(screen.getByText('Begrüßung')).toBeInTheDocument();

    hang = true;
    await advance(TASKS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // While the request hangs, the next tick waits for it.
    await advance(TASKS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await advance(TASKS_POLL_TIMEOUT_MS - TASKS_POLL_MS);
    expect(screen.getByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.')).toBeInTheDocument();

    hang = false;
    version = 2;
    tasks = [task('t-2', 'Wetter-App', 200), ...tasks];
    await advance(TASKS_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(screen.getByText('Wetter-App')).toBeInTheDocument();
    expect(
      screen.queryByText('Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.'),
    ).not.toBeInTheDocument();
  });
});
