import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskForm } from './TaskForm';
import { validateTaskForm } from './task-form';
import type { AdminTask } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function png(name = 'skizze.png', size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set(PNG_HEAD);

  return new File([bytes], name, { type: 'image/png' });
}

function savedTask(overrides: Partial<AdminTask> = {}): AdminTask {
  return {
    id: 'task-1',
    roomId: 'room-1',
    position: 1,
    title: 'Wetter-App',
    body: 'Baue eine Wetter-App.',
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

function chooseFiles(files: File[]) {
  fireEvent.change(screen.getByTestId('task-image-input'), { target: { files } });
}

describe('TaskForm (FR-17)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let imageResponse: () => Response;

  beforeEach(() => {
    setLocale('de');
    imageResponse = () =>
      Response.json(
        { image: { id: 'img-1', url: '/api/classroom/task-images/img-1', mime: 'image/png', sizeBytes: 64 } },
        { status: 201 },
      );
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === '/api/classroom/admin/rooms/room-1/tasks' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return Response.json({ task: savedTask({ title: body.title, body: body.body }) }, { status: 201 });
      }

      if (url === '/api/classroom/admin/tasks/task-1/images') {
        return imageResponse();
      }

      if (url === '/api/classroom/admin/tasks/task-1' && init?.method === 'PATCH') {
        const patch = JSON.parse(String(init.body));
        return Response.json({ task: savedTask({ ...patch, status: patch.startReleased ? 'released' : 'draft' }) });
      }

      return Response.json(
        { error: true, code: 'not_found', message: 'Nicht gefunden.', statusCode: 404 },
        { status: 404 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('checks title and text in German before saving', async () => {
    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Bitte gib einen Titel mit 1 bis 80 Zeichen ein.')).toBeInTheDocument();
    expect(screen.getByText('Bitte gib einen Aufgabentext mit 1 bis 4.000 Zeichen ein.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('limits title to 80 and text to 4,000 characters, keeping line breaks', () => {
    expect(validateTaskForm({ title: 'x'.repeat(80), body: 'a\nb', startReleased: false })).toEqual({});
    expect(validateTaskForm({ title: 'x'.repeat(81), body: 'a', startReleased: false }).title).toBeDefined();
    expect(validateTaskForm({ title: 'x', body: 'y'.repeat(4001), startReleased: false }).body).toBeDefined();
    expect(validateTaskForm({ title: '   ', body: '  \n ', startReleased: false })).toEqual({
      title: 'Bitte gib einen Titel mit 1 bis 80 Zeichen ein.',
      body: 'Bitte gib einen Aufgabentext mit 1 bis 4.000 Zeichen ein.',
    });
  });

  it('rejects a renamed file and an image over 3 MB with a German message', async () => {
    render(<TaskForm roomId="room-1" onSaved={vi.fn()} onCancel={vi.fn()} />);

    chooseFiles([new File(['<html>kein Bild</html>'], 'fake.png', { type: 'image/png' })]);
    expect(
      await screen.findByText('fake.png: Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.'),
    ).toBeInTheDocument();

    chooseFiles([png('gross.png', 3 * 1024 * 1024 + 1)]);
    expect(await screen.findByText('gross.png: Das Bild ist zu groß (max. 3 MB).')).toBeInTheDocument();

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('allows at most 3 images', async () => {
    render(<TaskForm roomId="room-1" onSaved={vi.fn()} onCancel={vi.fn()} />);

    chooseFiles([png('1.png'), png('2.png'), png('3.png'), png('4.png')]);

    expect(await screen.findByText('Eine Aufgabe kann höchstens 3 Bilder haben.')).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Bild hinzufügen' })).not.toBeInTheDocument();
  });

  it('creates the task, uploads each image as raw bytes, and releases it at start only after the images', async () => {
    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: '  Wetter-App ' } });
    fireEvent.change(screen.getByLabelText('Aufgabentext'), { target: { value: 'Zeile 1\nZeile 2' } });
    fireEvent.click(screen.getByLabelText(/Beim Start freigegeben/));

    const file = png();
    chooseFiles([file]);
    await screen.findByRole('img', { name: 'Bild 1' });

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const [createUrl, createInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(createUrl).toBe('/api/classroom/admin/rooms/room-1/tasks');
    expect(JSON.parse(String(createInit.body))).toEqual({
      title: 'Wetter-App',
      body: 'Zeile 1\nZeile 2',
      startReleased: false,
    });

    const [uploadUrl, uploadInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(uploadUrl).toBe('/api/classroom/admin/tasks/task-1/images');
    expect(uploadInit.method).toBe('POST');
    expect(uploadInit.body).toBe(file);

    const [releaseUrl, releaseInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(releaseUrl).toBe('/api/classroom/admin/tasks/task-1');
    expect(releaseInit.method).toBe('PATCH');
    expect(JSON.parse(String(releaseInit.body))).toEqual({ startReleased: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('creates a task released at start in one step when it has no images', async () => {
    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Quiz' } });
    fireEvent.change(screen.getByLabelText('Aufgabentext'), { target: { value: 'Text' } });
    fireEvent.click(screen.getByLabelText(/Beim Start freigegeben/));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toMatchObject({
      startReleased: true,
    });
  });

  it('keeps a task released at start unreleased while an image upload fails', async () => {
    imageResponse = () =>
      Response.json({ error: true, code: 'too_large', message: 'Zu groß.', statusCode: 413 }, { status: 413 });

    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Wetter-App' } });
    fireEvent.change(screen.getByLabelText('Aufgabentext'), { target: { value: 'Text' } });
    fireEvent.click(screen.getByLabelText(/Beim Start freigegeben/));
    chooseFiles([png()]);
    await screen.findByRole('img', { name: 'Bild 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Zu groß.')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')).toBe(false);
  });

  it('shows the German server error for an image and does not create the task twice on retry', async () => {
    imageResponse = () =>
      Response.json(
        {
          error: true,
          code: 'image_type',
          message: 'Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.',
          statusCode: 415,
          field: 'images',
        },
        { status: 415 },
      );

    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Wetter-App' } });
    fireEvent.change(screen.getByLabelText('Aufgabentext'), { target: { value: 'Text' } });
    chooseFiles([png()]);
    await screen.findByRole('img', { name: 'Bild 1' });

    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByText('Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Die Aufgabe ist gespeichert, aber nicht alle Bilder. Prüf die Bilder und speichere noch einmal.',
      ),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Aufgabe bearbeiten' })).toBeInTheDocument();

    imageResponse = () =>
      Response.json(
        { image: { id: 'img-1', url: '/api/classroom/task-images/img-1', mime: 'image/png', sizeBytes: 64 } },
        { status: 201 },
      );
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const creates = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/rooms/room-1/tasks'));
    expect(creates).toHaveLength(1);
  });

  it('edits only changed fields and deletes removed images', async () => {
    const task = savedTask({
      images: [{ id: 'img-9', url: '/api/classroom/task-images/img-9', mime: 'image/png', sizeBytes: 10 }],
    });
    fetchMock.mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return Response.json({ task: { ...task, title: 'Neu' } });
      }

      return Response.json({ ok: true });
    });

    const onSaved = vi.fn();
    render(<TaskForm roomId="room-1" task={task} onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bild 1 entfernen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    expect(fetchMock.mock.calls[0][0]).toBe('/api/classroom/admin/tasks/task-1');
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({ title: 'Neu' });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/classroom/admin/task-images/img-9');
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe('DELETE');
  });

  it('picks a shared project of any room as start template, and removes it, on save (FR-19)', async () => {
    const share = (id: string, title: string, roomId: string, roomName: string) => ({
      id,
      title,
      roomId,
      roomName,
      createdAt: 1,
      authorName: 'Mia',
      participantId: null,
      sizeBytes: 100,
      url: `/s/${id}`,
      taskId: null,
      taskTitle: null,
    });

    const template = { title: 'Grundgerüst', sizeBytes: 100, fileCount: 2, createdAt: 1 };

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === '/api/classroom/admin/shares') {
        return Response.json({
          shares: [share('s-1', 'Grundgerüst', 'prep', 'Vorbereitung'), share('s-2', 'Quiz', 'room-1', 'Abend')],
        });
      }

      if (url === '/api/classroom/admin/tasks/task-1/template') {
        return Response.json({ task: savedTask({ template: init?.method === 'DELETE' ? null : template }) });
      }

      return Response.json({ ok: true });
    });

    const onSaved = vi.fn();
    const { unmount } = render(<TaskForm roomId="room-1" task={savedTask()} onSaved={onSaved} onCancel={vi.fn()} />);

    expect(screen.getByTestId('task-template-current')).toHaveTextContent('Keine Vorlage');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Vorlage wählen' }));

    const select = await screen.findByRole('combobox', { name: 'Geteiltes Projekt als Vorlage' });
    expect(screen.getByRole('group', { name: 'Vorbereitung' })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 's-1' } });

    // Removing the unsaved choice resets the picker, so the same project can be picked again.
    fireEvent.click(screen.getByRole('button', { name: 'Vorlage entfernen' }));
    expect(screen.getByTestId('task-template-current')).toHaveTextContent('Keine Vorlage');
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: 's-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    const setCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/template'))!;
    expect((setCall[1] as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((setCall[1] as RequestInit).body))).toEqual({ shareId: 's-1' });
    unmount();

    // Editing a task with a template: show it and remove it.
    fetchMock.mockClear();
    render(<TaskForm roomId="room-1" task={savedTask({ template })} onSaved={onSaved} onCancel={vi.fn()} />);
    expect(screen.getByTestId('task-template-current')).toHaveTextContent('Grundgerüst');
    fireEvent.click(screen.getByRole('button', { name: 'Vorlage entfernen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));

    expect(fetchMock.mock.calls.map(([url, init]) => [String(url), (init as RequestInit).method])).toEqual([
      ['/api/classroom/admin/tasks/task-1/template', 'DELETE'],
    ]);
  });
});
