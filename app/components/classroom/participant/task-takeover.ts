import { atom, type ReadableAtom } from 'nanostores';
import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { toast } from 'react-toastify';
import { pickRoomModel, useParticipant, type ParticipantSession } from './classroom-chat';
import { onChatIdChange, rememberTakenTask } from './room-tasks';
import { takePendingTakeover } from './task-template';
import type { RoomTask, TaskImage } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * "In den Chat übernehmen" (FR-17). The task panel lives in the header, the
 * chat input in Chat.client; this module connects them. The panel posts a
 * request, the chat applies it: title and text into the input, images as
 * normal image attachments. Nothing is sent.
 */

export interface TakeoverRequest {
  task: RoomTask;
  seq: number;
}

export const taskTakeoverRequest = atom<TakeoverRequest | null>(null);

let seq = 0;

export function requestTaskTakeover(task: RoomTask): void {
  taskTakeoverRequest.set({ task, seq: ++seq });
}

/** Text for the chat input: title, blank line, task text. */
export function taskPromptText(task: Pick<RoomTask, 'title' | 'body'>): string {
  return `${task.title}\n\n${task.body}`;
}

/** Keep what is already typed; add the task below it, but never twice. */
export function mergeInput(current: string, text: string): string {
  if (!current.trim()) {
    return text;
  }

  if (current.includes(text)) {
    return current;
  }

  return `${current.replace(/\s+$/, '')}\n\n${text}`;
}

/**
 * Image support of the chosen room model (FR-17). Only a model known to be
 * text-only gets no images, the same rule as the server; unknown support
 * attaches them. A model outside the room gets none.
 */
export function modelReadsImages(session: ParticipantSession | null, modelId: string): boolean {
  const model = session?.room.models.find((entry) => entry.id === modelId);
  return model !== undefined && model.supportsImages !== false;
}

const EXTENSIONS: Record<TaskImage['mime'], string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export function taskImageFileName(image: TaskImage): string {
  return `aufgabe-${image.id.slice(0, 12)}.${EXTENSIONS[image.mime] ?? 'png'}`;
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Load a task image as a File plus data URL, the same shape as a pasted image. */
export async function loadTaskImage(
  image: TaskImage,
  fetchImpl: typeof fetch = fetch,
): Promise<{ file: File; dataUrl: string }> {
  const response = await fetchImpl(image.url, { credentials: 'same-origin' });

  if (!response.ok) {
    throw new Error(`image ${response.status}`);
  }

  const file = new File([await response.arrayBuffer()], taskImageFileName(image), { type: image.mime });

  return { file, dataUrl: await readDataUrl(file) };
}

export interface TakeoverTarget {
  readsImages: boolean;
  setInput: Dispatch<SetStateAction<string>>;
  getAttachedNames: () => string[];
  addImages: (files: File[], dataUrls: string[]) => void;
  fetchImpl?: typeof fetch;
}

export interface TakeoverResult {
  attached: number;
  failed: number;

  /** Images left out because the model cannot read images. */
  skipped: boolean;
}

/** Put the task into the chat input and attach its images. Never sends. */
export async function applyTaskTakeover(task: RoomTask, target: TakeoverTarget): Promise<TakeoverResult> {
  target.setInput((current) => mergeInput(current, taskPromptText(task)));

  if (task.images.length === 0) {
    return { attached: 0, failed: 0, skipped: false };
  }

  if (!target.readsImages) {
    return { attached: 0, failed: 0, skipped: true };
  }

  const present = new Set(target.getAttachedNames());
  const files: File[] = [];
  const dataUrls: string[] = [];

  let failed = 0;

  for (const image of task.images) {
    if (present.has(taskImageFileName(image))) {
      continue;
    }

    try {
      const loaded = await loadTaskImage(image, target.fetchImpl);
      files.push(loaded.file);
      dataUrls.push(loaded.dataUrl);
    } catch {
      failed++;
    }
  }

  if (files.length > 0) {
    target.addImages(files, dataUrls);
  }

  return { attached: files.length, failed, skipped: false };
}

export interface ChatTakeoverBindings {
  model: string;
  setInput: Dispatch<SetStateAction<string>>;
  uploadedFiles: File[];
  setUploadedFiles: Dispatch<SetStateAction<File[]>>;
  setImageDataList: Dispatch<SetStateAction<string[]>>;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  chatIdStore: ReadableAtom<string | undefined>;
}

/**
 * Used once in Chat.client: applies takeover requests to the chat input and
 * remembers the task per chat for the share dialog. No-op outside participant mode.
 */
export function useClassroomTaskTakeover(bindings: ChatTakeoverBindings): void {
  const session = useParticipant();
  const latest = useRef({ ...bindings, session });
  latest.current = { ...bindings, session };

  const { chatIdStore } = bindings;

  useEffect(() => {
    let previous = chatIdStore.get();

    // "Mit Vorlage starten" (FR-19) opened this chat: take the task over now.
    const takeOverPending = (id: string | undefined) => {
      const task = takePendingTakeover(id);

      if (task) {
        requestTaskTakeover(task);
      }
    };

    takeOverPending(previous);

    return chatIdStore.listen((next) => {
      onChatIdChange(previous, next);
      previous = next;
      takeOverPending(next);
    });
  }, [chatIdStore]);

  const active = session !== null;

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    let handled = 0;

    const handle = (request: TakeoverRequest | null) => {
      if (!request || request.seq <= handled) {
        return;
      }

      handled = request.seq;
      taskTakeoverRequest.set(null);

      const current = latest.current;

      /*
       * The chat switches to a room model in an effect. A takeover on the first render (after
       * "Mit Vorlage starten" reloads the page) can run before that, so use the same room model here.
       */
      const effectiveModel = current.session ? pickRoomModel(current.session, current.model) : current.model;
      const readsImages = modelReadsImages(current.session, effectiveModel);

      rememberTakenTask(
        current.chatIdStore.get(),
        { id: request.task.id, title: request.task.title },
        current.session?.room.id,
      );

      void applyTaskTakeover(request.task, {
        readsImages,
        setInput: current.setInput,
        getAttachedNames: () => latest.current.uploadedFiles.map((file) => file.name),
        addImages: (files, dataUrls) => {
          latest.current.setUploadedFiles((list) => [...list, ...files]);
          latest.current.setImageDataList((list) => [...list, ...dataUrls]);
        },
      }).then((result) => {
        latest.current.textareaRef?.current?.focus();

        if (result.skipped) {
          toast.info(t('The selected model cannot read images. Only the text was taken over.'));
        } else if (result.failed > 0) {
          toast.error(t('Some task images could not be loaded. The text was taken over.'));
        }
      });
    };

    handle(taskTakeoverRequest.get());

    return taskTakeoverRequest.listen(handle);
  }, [active]);
}
