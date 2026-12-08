import { act, render, screen, waitFor } from '@testing-library/react';
import { atom } from 'nanostores';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTakenTask, resetRoomTasksForTests } from './room-tasks';
import {
  applyTaskTakeover,
  mergeInput,
  requestTaskTakeover,
  taskTakeoverRequest,
  useClassroomTaskTakeover,
} from './task-takeover';
import { participantSession } from './test-fixtures';
import { classroomStore } from '~/lib/classroom/store';
import type { RoomTask, TaskImage } from '~/lib/classroom/types';
import { setLocale } from '~/lib/i18n';

const toastInfo = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-toastify', () => ({ toast: { info: toastInfo, error: toastError, success: vi.fn() } }));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);

const IMAGES: TaskImage[] = [
  { id: 'img-aaaaaaaaaaaa1', url: '/api/classroom/task-images/img-1', mime: 'image/png', sizeBytes: PNG.length },
  { id: 'img-bbbbbbbbbbbb2', url: '/api/classroom/task-images/img-2', mime: 'image/jpeg', sizeBytes: JPEG.length },
];

const TASK: RoomTask = {
  id: 't-2',
  title: 'Wetter-App',
  body: 'Baue eine Wetter-App.\nNutze die Skizze.',
  releasedAt: 100,
  updatedAt: 100,
  images: IMAGES,
};

const SONNET = 'anthropic/claude-sonnet-4.5';
const FLASH = 'google/gemini-flash';

function imageFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.endsWith('img-1')) {
      return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
    }

    if (url.endsWith('img-2')) {
      return new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg' } });
    }

    return new Response(null, { status: 404 });
  });
}

const chatIdStore = atom<string | undefined>(undefined);

/** Stand-in for Chat.client: the same state the real chat passes to the hook. */
function ChatHarness({ model }: { model: string }) {
  const [input, setInput] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [imageDataList, setImageDataList] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useClassroomTaskTakeover({
    model,
    setInput,
    uploadedFiles,
    setUploadedFiles,
    setImageDataList,
    textareaRef,
    chatIdStore,
  });

  return (
    <div>
      <textarea
        ref={textareaRef}
        aria-label="Eingabe"
        value={input}
        onChange={(event) => setInput(event.target.value)}
      />
      <ul aria-label="Anhänge">
        {uploadedFiles.map((file, index) => (
          <li key={file.name}>
            {file.name} {file.type} {imageDataList[index]?.slice(0, 22)}
          </li>
        ))}
      </ul>
    </div>
  );
}

describe('task takeover into the chat (FR-17)', () => {
  let fetchMock: ReturnType<typeof imageFetch>;

  beforeEach(() => {
    setLocale('de');
    resetRoomTasksForTests();
    taskTakeoverRequest.set(null);
    chatIdStore.set(undefined);
    classroomStore.set(participantSession());
    toastInfo.mockClear();
    toastError.mockClear();
    fetchMock = imageFetch();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    classroomStore.set(null);
    vi.unstubAllGlobals();
  });

  it('puts title and text into the input and attaches both images for a model with images; nothing is sent', async () => {
    render(<ChatHarness model={SONNET} />);

    act(() => requestTaskTakeover(TASK));

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(screen.getByLabelText('Eingabe')).toHaveValue('Wetter-App\n\nBaue eine Wetter-App.\nNutze die Skizze.');

    const attachments = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(attachments[0]).toBe('aufgabe-img-aaaaaaaa.png image/png data:image/png;base64,');
    expect(attachments[1]).toBe('aufgabe-img-bbbbbbbb.jpg image/jpeg data:image/jpeg;base64');

    // Only the two images were loaded; no chat request.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([IMAGES[0].url, IMAGES[1].url]);
    expect(toastInfo).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Eingabe')));
  });

  it('takes over only the text, with a hint, when the model cannot read images', async () => {
    render(<ChatHarness model={FLASH} />);

    act(() => requestTaskTakeover(TASK));

    await waitFor(() => expect(toastInfo).toHaveBeenCalledTimes(1));
    expect(toastInfo.mock.calls[0][0]).toBe(
      'Das gewählte Modell kann keine Bilder lesen. Nur der Text wurde übernommen.',
    );
    expect(screen.getByLabelText('Eingabe')).toHaveValue('Wetter-App\n\nBaue eine Wetter-App.\nNutze die Skizze.');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats a model outside the room as text-only', async () => {
    classroomStore.set(
      participantSession({ models: [{ id: SONNET, label: 'Sonnet', description: '', supportsImages: false }] }),
    );
    render(<ChatHarness model="unknown/model" />);

    act(() => requestTaskTakeover(TASK));

    await waitFor(() => expect(toastInfo).toHaveBeenCalledTimes(1));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the room model the chat will switch to when the model is not initialized yet (stale cookie)', async () => {
    sessionStorage.setItem('cmd.diy.tasks.pendingTakeover', JSON.stringify({ chatId: 'chat-tpl', task: TASK }));
    chatIdStore.set('chat-tpl');

    // A stale cookie model outside the room; the room default (Sonnet) reads images.
    render(<ChatHarness model="openai/gpt-old" />);

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(toastInfo).not.toHaveBeenCalled();
  });

  it('attaches the images when the room model has unknown image support, like the server', async () => {
    classroomStore.set(participantSession({ models: [{ id: SONNET, label: 'Sonnet', description: '' }] }));
    render(<ChatHarness model={SONNET} />);

    act(() => requestTaskTakeover(TASK));

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(toastInfo).not.toHaveBeenCalled();
  });

  it('does not attach the same images twice', async () => {
    render(<ChatHarness model={SONNET} />);

    act(() => requestTaskTakeover(TASK));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));

    act(() => requestTaskTakeover(TASK));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByLabelText('Eingabe')).toHaveValue('Wetter-App\n\nBaue eine Wetter-App.\nNutze die Skizze.');
  });

  it('remembers the task for the chat, also when the chat gets its id only after the first message', async () => {
    render(<ChatHarness model={FLASH} />);

    act(() => requestTaskTakeover(TASK));
    await waitFor(() => expect(getTakenTask(undefined)).toEqual({ id: 't-2', title: 'Wetter-App' }));

    act(() => chatIdStore.set('chat-1'));
    expect(getTakenTask('chat-1')).toEqual({ id: 't-2', title: 'Wetter-App' });
    expect(getTakenTask(undefined)).toBeNull();

    // Another chat keeps its own task.
    act(() => chatIdStore.set('chat-2'));
    act(() => requestTaskTakeover({ ...TASK, id: 't-3', title: 'Quiz' }));
    await waitFor(() => expect(getTakenTask('chat-2')).toEqual({ id: 't-3', title: 'Quiz' }));
    expect(getTakenTask('chat-1')).toEqual({ id: 't-2', title: 'Wetter-App' });
  });

  it('takes over the task after "Mit Vorlage starten" opened this chat (FR-19), once and only here', async () => {
    sessionStorage.setItem('cmd.diy.tasks.pendingTakeover', JSON.stringify({ chatId: 'chat-new', task: TASK }));
    chatIdStore.set('chat-other');

    const { unmount } = render(<ChatHarness model={FLASH} />);
    expect(screen.getByLabelText('Eingabe')).toHaveValue('');
    unmount();

    chatIdStore.set('chat-new');
    render(<ChatHarness model={FLASH} />);

    await waitFor(() =>
      expect(screen.getByLabelText('Eingabe')).toHaveValue('Wetter-App\n\nBaue eine Wetter-App.\nNutze die Skizze.'),
    );
    expect(sessionStorage.getItem('cmd.diy.tasks.pendingTakeover')).toBeNull();
    expect(getTakenTask('chat-new', 'room-1')).toEqual({ id: 't-2', title: 'Wetter-App' });
  });

  it('ignores a task taken over in another room when the chat is shared in a new room', async () => {
    render(<ChatHarness model={FLASH} />);
    act(() => chatIdStore.set('chat-r'));
    act(() => requestTaskTakeover(TASK));
    await waitFor(() => expect(getTakenTask('chat-r', 'room-1')).toEqual({ id: 't-2', title: 'Wetter-App' }));

    // Same browser project, later opened in a duplicated room of the next session.
    expect(getTakenTask('chat-r', 'room-2')).toBeNull();

    // Entries stored before the room was recorded count as none, too.
    window.localStorage.setItem('cmd.diy.tasks.taken.legacy', JSON.stringify({ id: 't-9', title: 'Alt' }));
    expect(getTakenTask('legacy', 'room-1')).toBeNull();
  });

  it('does not give a task taken over on "/" to an existing project opened from the history', async () => {
    render(<ChatHarness model={FLASH} />);

    act(() => requestTaskTakeover(TASK));
    await waitFor(() => expect(getTakenTask(undefined)).toEqual({ id: 't-2', title: 'Wetter-App' }));

    try {
      // The sidebar link changes the URL first; then the chat history loads the project and sets its id.
      window.history.pushState({}, '', '/chat/old-project');
      act(() => chatIdStore.set('old-project'));

      expect(getTakenTask('old-project')).toBeNull();
      expect(getTakenTask(undefined)).toBeNull();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('keeps text that was already typed', () => {
    expect(mergeInput('', 'A\n\nB')).toBe('A\n\nB');
    expect(mergeInput('Meine Idee  ', 'A\n\nB')).toBe('Meine Idee\n\nA\n\nB');
    expect(mergeInput('x A\n\nB', 'A\n\nB')).toBe('x A\n\nB');
  });

  it('reports images that could not be loaded', async () => {
    const setInput = vi.fn();
    const addImages = vi.fn();

    const result = await applyTaskTakeover(
      { ...TASK, images: [IMAGES[0], { ...IMAGES[1], url: '/missing' }] },
      { readsImages: true, setInput, getAttachedNames: () => [], addImages, fetchImpl: imageFetch() },
    );

    expect(result).toEqual({ attached: 1, failed: 1, skipped: false });
    expect(addImages).toHaveBeenCalledWith([expect.any(File)], [expect.stringMatching(/^data:image\/png;base64,/)]);
  });
});
