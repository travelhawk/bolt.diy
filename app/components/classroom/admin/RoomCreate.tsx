import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'react-toastify';
import { AdminShell, ErrorState, LoadingState } from './AdminUi';
import { RoomForm } from './RoomForm';
import { adminRequest, errorMessage } from './api';
import { duplicateToForm, emptyRoomForm, formToPayload, type RoomFormValues } from './room-form';
import { copyTaskImages, copyTaskTemplates, listTasks } from './task-api';
import { useAdminRoom } from './useAdminRoom';
import type { AdminRoom, AdminTask } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';

/**
 * /admin/rooms/new and /admin/rooms/new?from=<id> (duplicate). A duplicate
 * copies all settings except password, link and data (FR-04); the server
 * creates a new password and slug. The source tasks are copied with their
 * images (FR-17) and start templates (FR-19): drafts stay drafts, "released at start" ones are released.
 */
export function RoomCreate({ fromId }: { fromId?: string }) {
  const tr = useT();
  const navigate = useNavigate();
  const source = useAdminRoom(fromId);
  const sourceTasks = useSourceTasks(fromId);
  const blank = useMemo(() => emptyRoomForm(), []);

  async function create(values: RoomFormValues) {
    const tasks = sourceTasks.status === 'ready' ? sourceTasks.tasks : [];

    const { room } = await adminRequest<{ room: AdminRoom }>('/api/classroom/admin/rooms', {
      method: 'POST',
      body: {
        ...formToPayload(values, { includeEndsAt: true }),
        tasks: tasks.map((task) => ({ title: task.title, body: task.body, startReleased: task.startReleased })),
      },
    });

    if (tasks.length > 0 && (await copyTaskImages(tasks, room.id)) > 0) {
      toast.error(t('Room created, but not all task images could be copied. Check the tasks.'));
    }

    if (tasks.length > 0 && (await copyTaskTemplates(tasks, room.id)) > 0) {
      toast.error(t('Room created, but not all start templates could be copied. Check the tasks.'));
    }

    const own = values.password.trim();

    if (own) {
      try {
        await adminRequest(`/api/classroom/admin/rooms/${encodeURIComponent(room.id)}/password`, {
          method: 'POST',
          body: { password: own },
        });
      } catch {
        toast.error(t('Room created, but the password could not be set. Set it again on the room page.'));
      }
    }

    toast.success(t('Room created'));
    navigate(`/admin/rooms/${encodeURIComponent(room.id)}`);
  }

  const title = fromId ? tr('Duplicate room') : tr('New room');
  const back = { href: '/admin', label: tr('All rooms') };

  if (fromId && (source.state.status !== 'ready' || sourceTasks.status !== 'ready')) {
    const failed =
      source.state.status === 'error' ? source.state : sourceTasks.status === 'error' ? sourceTasks : undefined;

    return (
      <AdminShell title={title} back={back}>
        {failed ? (
          <ErrorState
            message={failed.message}
            onRetry={() => {
              void source.reload();
              sourceTasks.reload();
            }}
          />
        ) : (
          <LoadingState />
        )}
      </AdminShell>
    );
  }

  const taskCount = sourceTasks.status === 'ready' ? sourceTasks.tasks.length : 0;

  const initial = fromId && source.state.status === 'ready' ? duplicateToForm(source.state.room) : blank;

  return (
    <AdminShell title={title} back={back}>
      <p className="mb-4 flex items-start gap-2 text-sm text-bolt-elements-textSecondary">
        <span className="i-ph:clipboard-text mt-0.5 shrink-0" aria-hidden="true" />
        {fromId && taskCount > 0
          ? tr(
              '{count} tasks are copied. Only tasks marked “released at start” are released, the others stay drafts.',
              {
                count: taskCount,
              },
            )
          : tr('After creating the room, prepare tasks in the “Tasks” tab. They stay drafts until you release them.')}
      </p>
      <RoomForm
        mode="create"
        initial={initial}
        submitLabel={tr('Create room')}
        onSubmit={create}
        onCancel={() => navigate('/admin')}
      />
    </AdminShell>
  );
}

type SourceTasks =
  | { status: 'idle' | 'loading'; reload: () => void }
  | { status: 'error'; message: string; reload: () => void }
  | { status: 'ready'; tasks: AdminTask[]; reload: () => void };

/** Tasks of the room being duplicated (creation order, with images). */
function useSourceTasks(fromId: string | undefined): SourceTasks {
  const [attempt, setAttempt] = useState(0);

  const [state, setState] = useState<
    { status: 'idle' | 'loading' } | { status: 'error'; message: string } | { status: 'ready'; tasks: AdminTask[] }
  >({ status: fromId ? 'loading' : 'idle' });

  useEffect(() => {
    if (!fromId) {
      return undefined;
    }

    const controller = new AbortController();
    setState({ status: 'loading' });
    listTasks(fromId, controller.signal)
      .then((list) => setState({ status: 'ready', tasks: list.tasks }))
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', message: errorMessage(error) });
        }
      });

    return () => controller.abort();
  }, [fromId, attempt]);

  return { ...state, reload: () => setAttempt((value) => value + 1) };
}
