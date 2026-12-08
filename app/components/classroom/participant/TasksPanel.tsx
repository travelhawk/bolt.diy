import { useStore } from '@nanostores/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import {
  fetchRoomTasks,
  loadSeenTasks,
  roomTasksStore,
  saveSeenTasks,
  taskSeenKey,
  TasksRequestError,
  TASKS_POLL_MS,
  TASKS_POLL_TIMEOUT_MS,
  type RoomTasksState,
} from './room-tasks';
import { requestTaskTakeover } from './task-takeover';
import { openTaskTemplate, StorageBlockedError } from './task-template';
import { refreshClassroom } from '~/lib/classroom/store';
import type { RoomTask } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

interface PollCallbacks {
  onFirst: (tasks: RoomTask[]) => void;
  onFresh: (tasks: RoomTask[]) => void;
}

/**
 * Poll the room's released tasks every `pollMs` with the change marker
 * (unchanged polls carry no task data). Pauses while the tab is hidden and
 * polls right away when it is shown again.
 */
function useRoomTasksPolling(roomId: string, pollMs: number, callbacks: PollCallbacks): () => void {
  const callbackRef = useRef(callbacks);
  callbackRef.current = callbacks;

  const pollRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let active = true;
    let inflight = false;
    let known: Set<string> | null = null;

    const controller = new AbortController();

    roomTasksStore.set({ status: 'loading', tasks: [], currentTaskId: null, stale: false });

    const poll = async () => {
      if (inflight || !active) {
        return;
      }

      inflight = true;

      // Each poll has its own deadline: a hung request must not block the following polls.
      const request = new AbortController();
      const abortRequest = () => request.abort();
      const deadline = setTimeout(abortRequest, TASKS_POLL_TIMEOUT_MS);
      controller.signal.addEventListener('abort', abortRequest);

      try {
        const previous = roomTasksStore.get();
        const result = await fetchRoomTasks(previous.marker, request.signal);

        if (!active) {
          return;
        }

        if (!result.changed) {
          roomTasksStore.set({ ...previous, status: 'ready', stale: false, marker: result.marker });
          return;
        }

        roomTasksStore.set({
          status: 'ready',
          tasks: result.tasks,
          currentTaskId: result.currentTaskId,
          marker: result.marker,
          stale: false,
        });

        if (known === null) {
          callbackRef.current.onFirst(result.tasks);
        } else {
          const seenBefore = known;
          const fresh = result.tasks.filter((task) => !seenBefore.has(taskSeenKey(task)));

          if (fresh.length > 0) {
            callbackRef.current.onFresh(fresh);
          }
        }

        known = new Set(result.tasks.map(taskSeenKey));
      } catch (error) {
        if (!active) {
          return;
        }

        const previous = roomTasksStore.get();
        roomTasksStore.set(
          previous.status === 'ready' ? { ...previous, stale: true } : { ...previous, status: 'error' },
        );

        // A lost session (room deleted, left in another tab) is handled by the session refresh.
        if (error instanceof TasksRequestError && error.status === 401) {
          void refreshClassroom();
        }
      } finally {
        clearTimeout(deadline);
        controller.signal.removeEventListener('abort', abortRequest);
        inflight = false;
      }
    };

    pollRef.current = () => void poll();
    void poll();

    const timer = setInterval(() => {
      if (!document.hidden) {
        void poll();
      }
    }, pollMs);

    const onVisibility = () => {
      if (!document.hidden) {
        void poll();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [roomId, pollMs]);

  return useCallback(() => pollRef.current(), []);
}

/**
 * Header button "Aufgaben" with a badge for unseen tasks, plus the side panel
 * (FR-17). A new task shows a short toast; nothing takes the focus away from
 * the editor. On the first visit to a room with released tasks the panel
 * opens once, so the task is visible right after joining.
 */
export function TasksButton({ roomId, pollMs = TASKS_POLL_MS }: { roomId: string; pollMs?: number }) {
  const tr = useT();
  const state = useStore(roomTasksStore);
  const [open, setOpen] = useState(false);
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());

  const retry = useRoomTasksPolling(roomId, pollMs, {
    onFirst: (tasks) => {
      const stored = loadSeenTasks(roomId);

      if (stored === null) {
        saveSeenTasks(roomId, []);

        if (tasks.length > 0) {
          setFocusOnOpen(false);
          setOpen(true);
        }
      }

      setSeen(stored ?? new Set());
    },
    onFresh: (tasks) => {
      toast.info(t('New task: {title}', { title: tasks[0].title }), {
        toastId: `classroom-task-${taskSeenKey(tasks[0])}`,
        autoClose: 6000,
        onClick: () => {
          setFocusOnOpen(true);
          setOpen(true);
        },
      });
    },
  });

  // While the panel is open, every listed task counts as seen.
  useEffect(() => {
    if (!open || state.tasks.length === 0) {
      return;
    }

    setSeen((current) => {
      const keys = state.tasks.map(taskSeenKey);

      if (keys.every((key) => current.has(key))) {
        return current;
      }

      const next = new Set([...current, ...keys]);
      saveSeenTasks(roomId, next);

      return next;
    });
  }, [open, state.tasks, roomId]);

  const unseen = state.tasks.filter((task) => !seen.has(taskSeenKey(task))).length;
  const showBadge = !open && unseen > 0;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFocusOnOpen(true);
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={showBadge ? tr('Tasks, {count} new', { count: unseen }) : tr('Tasks')}
        title={tr('Tasks')}
        data-testid="classroom-tasks-button"
        className={classNames(
          'relative flex items-center gap-1 rounded-md px-2 py-1 text-xs',
          'text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary',
          'hover:bg-bolt-elements-item-backgroundActive transition-colors',
          open ? 'bg-bolt-elements-item-backgroundActive text-bolt-elements-textPrimary' : '',
        )}
      >
        <span className="i-ph:clipboard-text text-base" aria-hidden="true" />
        <span className="hidden sm:inline">{tr('Tasks')}</span>
        {showBadge && (
          <span
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-semibold leading-none text-accent-on"
            data-testid="classroom-tasks-badge"
          >
            {unseen}
          </span>
        )}
      </button>
      {open && (
        <TasksDrawer
          state={state}
          autoFocus={focusOnOpen}
          onClose={() => setOpen(false)}
          onRetry={retry}
          onTakeover={(task) => {
            requestTaskTakeover(task);
            setOpen(false);
          }}
          onStartTemplate={async (task) => {
            try {
              await openTaskTemplate(task, roomId);
            } catch (error) {
              toast.error(
                error instanceof StorageBlockedError
                  ? t('Your browser does not allow saving projects. Turn off private mode and try again.')
                  : t('The template could not be loaded. Please try again.'),
              );
            }
          }}
        />
      )}
    </>
  );
}

export function TasksDrawer({
  state,
  autoFocus,
  onClose,
  onRetry,
  onTakeover,
  onStartTemplate,
}: {
  state: RoomTasksState;
  autoFocus: boolean;
  onClose: () => void;
  onRetry: () => void;
  onTakeover: (task: RoomTask) => void;
  onStartTemplate?: (task: RoomTask) => Promise<void>;
}) {
  const tr = useT();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (autoFocus) {
      closeRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', onKey);

    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const panel = (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="classroom-tasks-title"
      className="fixed inset-y-0 right-0 z-max flex w-full max-w-full flex-col border-l border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary shadow-xl sm:w-[26rem]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-bolt-elements-borderColor px-4 py-3">
        <h2 id="classroom-tasks-title" className="flex items-center gap-2 text-base font-semibold">
          <span className="i-ph:clipboard-text" aria-hidden="true" />
          {tr('Tasks')}
        </h2>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={tr('Close')}
          className="flex h-8 w-8 items-center justify-center rounded-md text-bolt-elements-textSecondary hover:bg-bolt-elements-item-backgroundActive hover:text-bolt-elements-textPrimary"
        >
          <span className="i-ph:x text-lg" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {state.stale && (
          <p role="status" className="mb-3 text-xs text-yellow-600 dark:text-yellow-400">
            {tr('Could not refresh. Next try in a few seconds.')}
          </p>
        )}
        {state.status === 'loading' || state.status === 'idle' ? (
          <div role="status" className="flex items-center justify-center gap-2 py-12 text-bolt-elements-textSecondary">
            <span className="i-svg-spinners:90-ring-with-bg text-xl" aria-hidden="true" />
            <span>{tr('Loading…')}</span>
          </div>
        ) : state.status === 'error' ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="i-ph:warning-circle text-2xl text-bolt-elements-icon-error" aria-hidden="true" />
            <p className="text-sm">{tr('The tasks could not be loaded.')}</p>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-bolt-elements-borderColor px-3 py-1.5 text-sm hover:bg-bolt-elements-item-backgroundActive"
            >
              {tr('Try again')}
            </button>
          </div>
        ) : state.tasks.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center text-bolt-elements-textSecondary">
            <span className="i-ph:clipboard-text text-3xl text-bolt-elements-textTertiary" aria-hidden="true" />
            <p className="text-sm">{tr('No tasks yet. New tasks from the leader appear here.')}</p>
          </div>
        ) : (
          <ol className="flex flex-col gap-4" aria-label={tr('Tasks')}>
            {state.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                current={task.id === state.currentTaskId}
                onTakeover={() => onTakeover(task)}
                onStartTemplate={task.hasTemplate && onStartTemplate ? () => onStartTemplate(task) : undefined}
              />
            ))}
          </ol>
        )}
      </div>
    </aside>
  );

  return typeof document === 'undefined' ? panel : createPortal(panel, document.body);
}

function TaskCard({
  task,
  current,
  onTakeover,
  onStartTemplate,
}: {
  task: RoomTask;
  current: boolean;
  onTakeover: () => void;
  onStartTemplate?: () => Promise<void>;
}) {
  const tr = useT();
  const [starting, setStarting] = useState(false);

  return (
    <li
      className={classNames(
        'flex flex-col gap-3 rounded-lg border bg-bolt-elements-background-depth-2 p-4',
        current ? 'border-accent-500/60' : 'border-bolt-elements-borderColor',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words font-semibold">{task.title}</h3>
        {current && (
          <span className="shrink-0 rounded-full bg-accent-500/10 px-2 py-0.5 text-xs font-medium text-accent-600 dark:text-accent-400">
            {tr('Current')}
          </span>
        )}
      </div>
      <p className="whitespace-pre-wrap break-words text-sm text-bolt-elements-textSecondary">{task.body}</p>
      {task.images.length > 0 && (
        <ul className="grid grid-cols-3 gap-2" aria-label={tr('Images')}>
          {task.images.map((image, index) => (
            <li key={image.id}>
              <a
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block overflow-hidden rounded border border-bolt-elements-borderColor bg-bolt-elements-background-depth-3"
              >
                <img
                  src={image.url}
                  alt={tr('Image {number} of {title}', { number: index + 1, title: task.title })}
                  className="aspect-square w-full object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {onStartTemplate && (
          <button
            type="button"
            disabled={starting}
            onClick={() => {
              setStarting(true);
              void onStartTemplate().finally(() => setStarting(false));
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-accent-500 px-3 py-1.5 text-xs font-medium text-accent-on hover:bg-accent-600 disabled:opacity-60"
          >
            <span className={starting ? 'i-svg-spinners:90-ring-with-bg' : 'i-ph:rocket-launch'} aria-hidden="true" />
            {tr('Start with template')}
          </button>
        )}
        <button
          type="button"
          onClick={onTakeover}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-bolt-elements-button-primary-background px-3 py-1.5 text-xs font-medium text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover"
        >
          <span className="i-ph:arrow-bend-down-left" aria-hidden="true" />
          {tr('Take over into chat')}
        </button>
      </div>
    </li>
  );
}
