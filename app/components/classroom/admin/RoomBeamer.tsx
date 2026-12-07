import { useEffect, useRef, useState } from 'react';
import { ErrorState, LoadingState } from './AdminUi';
import { RoomQr } from './RoomAccess';
import { listTasks } from './task-api';
import { useAdminRoom } from './useAdminRoom';
import type { AdminTask } from '~/lib/classroom/types';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/** FR-17: a newly released task must show up within 10 s. */
export const BEAMER_TASK_POLL_MS = 5000;

/** Link without protocol, easier to type from the back of the room. */
export function displayLink(url: string) {
  return url.replace(/^https?:\/\//, '');
}

/**
 * /admin/rooms/:id/beamer (FR-06): QR code, link, password and room name, big
 * and high-contrast for a projector. Light background on purpose: QR scanners
 * and projectors work best with dark on light. With a released task, the
 * current task (FR-17) is shown next to QR code and password.
 */
export function RoomBeamer({ roomId, pollMs = BEAMER_TASK_POLL_MS }: { roomId: string; pollMs?: number }) {
  const tr = useT();
  const { state, reload } = useAdminRoom(roomId);
  const currentTask = useCurrentTask(roomId, pollMs);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);

    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  if (state.status !== 'ready') {
    return (
      <div className="flex min-h-full w-full items-center justify-center bg-white p-6 text-black">
        {state.status === 'loading' ? (
          <LoadingState />
        ) : (
          <ErrorState message={state.message} onRetry={() => void reload()} />
        )}
      </div>
    );
  }

  const { room } = state;

  const fullscreenButton = (
    <div className="absolute right-4 top-4 flex gap-2 print:hidden">
      <button
        type="button"
        onClick={toggleFullscreen}
        className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
      >
        <span className={fullscreen ? 'i-ph:arrows-in' : 'i-ph:arrows-out'} aria-hidden="true" />
        {fullscreen ? tr('Exit full screen') : tr('Full screen')}
      </button>
    </div>
  );

  const closedNote = room.status === 'closed' && (
    <p className="rounded-md bg-red-100 px-4 py-2 text-[clamp(1rem,3vh,2rem)] font-semibold text-red-700">
      {tr('This room is closed.')}
    </p>
  );

  if (currentTask) {
    return (
      <div className="relative flex min-h-full w-full flex-col gap-[3vh] overflow-auto bg-white px-[3vw] py-[3vh] text-black">
        {fullscreenButton}
        <h1 className="max-w-full break-words pr-40 text-[clamp(1.5rem,4vh,3rem)] font-bold leading-tight">
          {room.name}
        </h1>
        <div className="grid flex-1 gap-[3vw] lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <BeamerTask task={currentTask} />
          <aside className="flex min-w-0 flex-col items-center gap-[2.5vh] text-center">
            <RoomQr value={room.joinUrl} className="w-[min(42vh,70vw)] shadow-none lg:w-[min(42vh,26vw)]" />
            <div className="min-w-0">
              <p className="text-[clamp(0.9rem,2vh,1.5rem)] font-medium uppercase tracking-wide text-gray-600">
                {tr('Link')}
              </p>
              <p className="break-all font-mono text-[clamp(0.9rem,2.4vh,1.9rem)] font-semibold leading-tight">
                {displayLink(room.joinUrl)}
              </p>
            </div>
            <div>
              <p className="text-[clamp(0.9rem,2vh,1.5rem)] font-medium uppercase tracking-wide text-gray-600">
                {tr('Password')}
              </p>
              <p className="font-mono text-[clamp(1.25rem,4.5vh,3.25rem)] font-bold leading-tight [overflow-wrap:anywhere]">
                {room.password || '–'}
              </p>
            </div>
            {closedNote}
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-full w-full flex-col items-center justify-center gap-[3vh] overflow-auto bg-white px-[4vw] py-[4vh] text-black">
      {fullscreenButton}

      <h1 className="max-w-full break-words text-center text-[clamp(2rem,6vh,5rem)] font-bold leading-tight">
        {room.name}
      </h1>

      <div className="flex w-full flex-col items-center justify-center gap-[4vw] lg:flex-row">
        <RoomQr value={room.joinUrl} className="w-[min(60vh,80vw)] shadow-none lg:w-[min(62vh,42vw)]" />

        <div className="flex min-w-0 flex-col items-center gap-[3vh] text-center lg:items-start lg:text-left">
          <div className="min-w-0">
            <p className="text-[clamp(1rem,2.6vh,2rem)] font-medium uppercase tracking-wide text-gray-600">
              {tr('Link')}
            </p>
            <p className="break-all font-mono text-[clamp(1.25rem,4.2vh,3.5rem)] font-semibold leading-tight">
              {displayLink(room.joinUrl)}
            </p>
          </div>
          <div>
            <p className="text-[clamp(1rem,2.6vh,2rem)] font-medium uppercase tracking-wide text-gray-600">
              {tr('Password')}
            </p>
            <p className="break-all font-mono text-[clamp(2rem,8vh,6rem)] font-bold leading-tight">
              {room.password || '–'}
            </p>
          </div>
          {closedNote}
        </div>
      </div>
    </div>
  );
}

/** Current task of the room (latest released one that is still released), refreshed every `pollMs`. */
export function useCurrentTask(roomId: string, pollMs: number): AdminTask | null {
  const [task, setTask] = useState<AdminTask | null>(null);
  const marker = useRef<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;

    const load = async () => {
      controller?.abort();
      controller = new AbortController();

      try {
        const list = await listTasks(roomId, controller.signal);

        if (active && list.marker !== marker.current) {
          marker.current = list.marker;
          setTask(list.currentTask);
        }
      } catch {
        // Keep showing the last state; the next poll tries again.
      }
    };

    void load();

    const timer = setInterval(() => void load(), pollMs);

    return () => {
      active = false;
      clearInterval(timer);
      controller?.abort();
    };
  }, [roomId, pollMs]);

  return task;
}

function BeamerTask({ task }: { task: AdminTask }) {
  const tr = useT();
  const many = task.images.length > 1;

  return (
    <section className="flex min-w-0 flex-col gap-[2vh]" aria-label={tr('Current task')}>
      <p className="text-[clamp(0.9rem,2vh,1.5rem)] font-medium uppercase tracking-wide text-gray-600">
        {tr('Current task')}
      </p>
      <h2 className="break-words text-[clamp(1.75rem,5.5vh,4.5rem)] font-bold leading-tight">{task.title}</h2>
      <p className="whitespace-pre-wrap break-words text-[clamp(1.1rem,3.2vh,2.5rem)] leading-snug">{task.body}</p>
      {task.images.length > 0 && (
        <div className="flex flex-wrap gap-[1.5vw]">
          {task.images.map((image, index) => (
            <img
              key={image.id}
              src={image.url}
              alt={tr('Image {number}', { number: index + 1 })}
              className={classNames(
                'rounded-md border border-gray-200 object-contain',
                many ? 'max-h-[32vh] max-w-[calc(50%-1vw)]' : 'max-h-[45vh] max-w-full',
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
}
