import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { cardClass, EmptyBlock, ErrorState, LoadingState, primaryButtonClass } from './AdminUi';
import { TaskForm } from './TaskForm';
import { errorMessage } from './api';
import { deleteTask, listTasks, releaseTask, withdrawTask } from './task-api';
import { taskNumbers } from './task-form';
import { Badge } from '~/components/ui/Badge';
import { Button } from '~/components/ui/Button';
import { ConfirmationDialog } from '~/components/ui/Dialog';
import { TASK_LIMITS } from '~/lib/classroom/tasks';
import type { AdminTask, AdminTaskList } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; list: AdminTaskList };
type Mode = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; task: AdminTask };

/**
 * "Aufgaben" tab (FR-17): prepare tasks as drafts, release them during the
 * session, withdraw, edit and delete. Numbered in creation order.
 */
export function TaskManager({ roomId }: { roomId: string }) {
  const tr = useT();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminTask>();

  const load = useCallback(async () => {
    try {
      setState({ status: 'ready', list: await listTasks(roomId) });
    } catch (error) {
      // A failed refresh keeps the list on screen; the action itself already reported its error.
      setState((current) => (current.status === 'ready' ? current : { status: 'error', message: errorMessage(error) }));
    }
  }, [roomId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, action: () => Promise<unknown>, success?: string) {
    setBusy(key);

    try {
      await action();

      if (success) {
        toast.success(success);
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      await load();
      setBusy(null);
    }
  }

  if (state.status === 'loading') {
    return <LoadingState />;
  }

  if (state.status === 'error') {
    return <ErrorState message={state.message} onRetry={() => void load()} />;
  }

  const { tasks, currentTask } = state.list;
  const numbers = taskNumbers(tasks);
  const full = tasks.length >= TASK_LIMITS.tasksPerRoom;

  if (mode.kind !== 'list') {
    return (
      <TaskForm
        key={mode.kind === 'edit' ? mode.task.id : 'new'}
        roomId={roomId}
        task={mode.kind === 'edit' ? mode.task : undefined}
        onSaved={() => {
          toast.success(t('Task saved'));
          setMode({ kind: 'list' });
          void load();
        }}
        onCancel={() => {
          setMode({ kind: 'list' });
          void load();
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-bolt-elements-textSecondary">
          {tr('Drafts are only visible to you. Released tasks appear for everyone in the room.')}
        </p>
        <Button
          className={primaryButtonClass}
          onClick={() => setMode({ kind: 'create' })}
          disabled={full || busy !== null}
        >
          <span className="i-ph:plus mr-1.5" aria-hidden="true" />
          {tr('New task')}
        </Button>
      </div>
      {full && (
        <p role="status" className="text-xs text-bolt-elements-textSecondary">
          {tr('A room can have at most {count} tasks.', { count: TASK_LIMITS.tasksPerRoom })}
        </p>
      )}

      {tasks.length === 0 ? (
        <EmptyBlock icon="i-ph:clipboard-text" title={tr('No tasks yet. Prepare them here and release them later.')} />
      ) : (
        <ol className="flex flex-col gap-3" aria-label={tr('Tasks')}>
          {tasks.map((task) => {
            const number = numbers.get(task.id) ?? 0;
            const released = task.status === 'released';
            const isCurrent = currentTask?.id === task.id;

            return (
              <li key={task.id} className={classNames(cardClass, 'flex flex-col gap-3 p-4')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-bolt-elements-textSecondary">{tr('Task {number}', { number })}</p>
                    <h3 className="break-words font-medium">{task.title}</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {released ? (
                      <Badge variant="success">{tr('Released')}</Badge>
                    ) : (
                      <Badge variant="secondary" className="border border-bolt-elements-borderColor">
                        {tr('Draft')}
                      </Badge>
                    )}
                    {isCurrent && <Badge variant="info">{tr('Current')}</Badge>}
                    {task.startReleased && (
                      <Badge variant="subtle" size="md">
                        <span className="i-ph:play-circle" aria-hidden="true" />
                        {tr('Released at start')}
                      </Badge>
                    )}
                  </div>
                </div>

                <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-bolt-elements-textSecondary">
                  {task.body}
                </p>

                {task.images.length > 0 && (
                  <ul className="flex flex-wrap gap-2" aria-label={tr('Images')}>
                    {task.images.map((image, index) => (
                      <li key={image.id}>
                        <img
                          src={image.url}
                          alt={tr('Image {number}', { number: index + 1 })}
                          className="h-14 w-14 rounded border border-bolt-elements-borderColor object-cover"
                        />
                      </li>
                    ))}
                  </ul>
                )}

                {task.template && (
                  <p className="flex items-center gap-1.5 text-xs text-bolt-elements-textSecondary">
                    <span className="i-ph:package" aria-hidden="true" />
                    {tr('Start template: {title}', { title: task.template.title })}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-bolt-elements-textTertiary">
                    {tr('{count} shared', { count: task.shareCount })}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {!released && (
                      <Button
                        size="sm"
                        className={primaryButtonClass}
                        disabled={busy !== null}
                        onClick={() => void run(`release-${task.id}`, () => releaseTask(task.id), t('Task released'))}
                      >
                        <span className="i-ph:megaphone mr-1.5" aria-hidden="true" />
                        {tr('Release')}
                      </Button>
                    )}
                    {released && !isCurrent && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() => void run(`release-${task.id}`, () => releaseTask(task.id))}
                      >
                        <span className="i-ph:arrow-circle-up mr-1.5" aria-hidden="true" />
                        {tr('Show as current')}
                      </Button>
                    )}
                    {released && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() =>
                          void run(`withdraw-${task.id}`, () => withdrawTask(task.id), t('Task withdrawn'))
                        }
                      >
                        <span className="i-ph:eye-slash mr-1.5" aria-hidden="true" />
                        {tr('Withdraw')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => setMode({ kind: 'edit', task })}
                    >
                      <span className="i-ph:pencil-simple mr-1.5" aria-hidden="true" />
                      {tr('Edit')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-500 hover:text-red-600"
                      disabled={busy !== null}
                      onClick={() => setPendingDelete(task)}
                      aria-label={tr('Delete {title}', { title: task.title })}
                    >
                      <span className="i-ph:trash" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <ConfirmationDialog
        isOpen={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(undefined)}
        title={tr('Delete task?')}
        description={tr(
          '“{title}” and its images will be removed. Shared projects for it then count as “Without task”.',
          { title: pendingDelete?.title ?? '' },
        )}
        confirmLabel={tr('Delete')}
        cancelLabel={tr('Cancel')}
        variant="destructive"
        isLoading={busy === 'delete'}
        onConfirm={() => {
          const task = pendingDelete;

          if (task) {
            void run('delete', () => deleteTask(task.id), t('Task deleted')).then(() => setPendingDelete(undefined));
          }
        }}
      />
    </div>
  );
}
