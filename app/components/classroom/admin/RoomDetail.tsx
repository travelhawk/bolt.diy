import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'react-toastify';
import { AdminShell, cardClass, ErrorState, LoadingState, primaryButtonClass, StatusBadge } from './AdminUi';
import { Gallery } from './Gallery';
import { RoomAccess } from './RoomAccess';
import { RoomForm } from './RoomForm';
import { TaskManager } from './TaskManager';
import { UsageTable } from './UsageTable';
import { adminRequest, errorMessage } from './api';
import { formToPayload, percentOf, roomToForm, type RoomFormValues } from './room-form';
import { useAdminRoom } from './useAdminRoom';
import { Button } from '~/components/ui/Button';
import { ConfirmationDialog } from '~/components/ui/Dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/Tabs';
import type { AdminRoom } from '~/lib/classroom/types';
import { formatDateTime, formatUsd, t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

type Pending = 'close' | 'delete' | null;

/** /admin/rooms/:id: access, tasks, edit, usage and gallery of one room. */
export function RoomDetail({ roomId }: { roomId: string }) {
  const tr = useT();
  const navigate = useNavigate();
  const { state, reload, setRoom } = useAdminRoom(roomId);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState('access');

  const back = { href: '/admin', label: tr('All rooms') };

  if (state.status === 'loading') {
    return (
      <AdminShell back={back}>
        <LoadingState />
      </AdminShell>
    );
  }

  if (state.status === 'error') {
    return (
      <AdminShell back={back}>
        <ErrorState message={state.message} onRetry={state.notFound ? undefined : () => void reload()} />
      </AdminShell>
    );
  }

  const { room } = state;
  const base = `/api/classroom/admin/rooms/${encodeURIComponent(room.id)}`;

  async function run(key: string, task: () => Promise<void>) {
    setBusy(key);

    try {
      await task();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(null);
      setPending(null);
    }
  }

  const closeRoom = () =>
    run('close', async () => {
      const data = await adminRequest<{ room: AdminRoom }>(`${base}/close`, { method: 'POST' });
      setRoom(data.room);
      toast.success(t('Room closed'));
    });

  const deleteRoom = () =>
    run('delete', async () => {
      await adminRequest(base, { method: 'DELETE' });
      toast.success(t('Room deleted'));
      navigate('/admin');
    });

  const openAsLeader = () =>
    run('join', async () => {
      await adminRequest(`${base}/join`, { method: 'POST' });

      // Full reload so the editor starts with the new participant session.
      window.location.assign('/');
    });

  async function save(values: RoomFormValues) {
    const saved = roomToForm(room);

    const body: Partial<ReturnType<typeof formToPayload>> = formToPayload(values, {
      includeEndsAt: values.endsAt !== saved.endsAt,
    });

    // Unchanged models are left out, so the save does not depend on the model list being reachable.
    if (JSON.stringify(body.models) === JSON.stringify(formToPayload(saved, { includeEndsAt: false }).models)) {
      delete body.models;
    }

    const data = await adminRequest<{ room: AdminRoom }>(base, { method: 'PATCH', body });
    setRoom({ ...data.room, password: data.room.password || room.password });
    toast.success(t('Saved'));
  }

  return (
    <AdminShell
      back={back}
      title={
        <span className="flex flex-wrap items-center gap-3">
          {room.name}
          <StatusBadge status={room.status} />
        </span>
      }
      actions={
        <>
          <Button className={primaryButtonClass} onClick={() => void openAsLeader()} disabled={busy !== null}>
            <span className="i-ph:sign-in mr-1.5" aria-hidden="true" />
            {tr('Open as leader')}
          </Button>
          <a
            href={`/admin/rooms/${encodeURIComponent(room.id)}/beamer`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-bolt-elements-borderColor px-4 text-sm font-medium text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-2"
          >
            <span className="i-ph:projector-screen" aria-hidden="true" />
            {tr('Projector view')}
          </a>
        </>
      }
    >
      <RoomSummary room={room} />

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList className="mb-4 flex w-full justify-start overflow-x-auto sm:w-auto sm:inline-flex">
          <TabsTrigger value="access">{tr('Access')}</TabsTrigger>
          <TabsTrigger value="tasks">{tr('Tasks')}</TabsTrigger>
          <TabsTrigger value="gallery">{tr('Gallery')}</TabsTrigger>
          <TabsTrigger value="usage">{tr('Usage')}</TabsTrigger>
          <TabsTrigger value="edit">{tr('Settings')}</TabsTrigger>
        </TabsList>
        <TabsContent value="access">
          <RoomAccess room={room} onPassword={(password) => setRoom({ ...room, password })} />
        </TabsContent>
        <TabsContent value="tasks">
          <TaskManager roomId={room.id} />
        </TabsContent>
        <TabsContent value="gallery">
          <Gallery roomId={room.id} />
        </TabsContent>
        <TabsContent value="usage">
          <UsageTable roomId={room.id} />
        </TabsContent>
        <TabsContent value="edit">
          <RoomForm mode="edit" initial={roomToForm(room)} submitLabel={tr('Save')} onSubmit={save} />
        </TabsContent>
      </Tabs>

      <section className={classNames(cardClass, 'mt-8 flex flex-col gap-3 p-4')}>
        <h2 className="text-sm font-semibold">{tr('More actions')}</h2>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/admin/rooms/new?from=${encodeURIComponent(room.id)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-bolt-elements-borderColor px-4 text-sm font-medium text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-3"
          >
            <span className="i-ph:copy" aria-hidden="true" />
            {tr('Duplicate')}
          </a>
          {room.status === 'active' && (
            <Button variant="outline" onClick={() => setPending('close')} disabled={busy !== null}>
              <span className="i-ph:lock mr-1.5" aria-hidden="true" />
              {tr('Close room')}
            </Button>
          )}
          <Button
            variant="outline"
            className="text-red-500 hover:text-red-600"
            onClick={() => setPending('delete')}
            disabled={busy !== null}
          >
            <span className="i-ph:trash mr-1.5" aria-hidden="true" />
            {tr('Delete room')}
          </Button>
        </div>
      </section>

      <ConfirmationDialog
        isOpen={pending === 'close'}
        onClose={() => setPending(null)}
        title={tr('Close room now?')}
        description={tr('Nobody can join and the AI stops for everyone in this room. Shared links stay visible.')}
        confirmLabel={tr('Close room')}
        cancelLabel={tr('Cancel')}
        isLoading={busy === 'close'}
        onConfirm={() => void closeRoom()}
      />
      <ConfirmationDialog
        isOpen={pending === 'delete'}
        onClose={() => setPending(null)}
        title={tr('Delete room for good?')}
        description={tr(
          'This removes the room, all participant names, the usage data, all shared projects and all tasks with their images. Shared links then show “not found”. This cannot be undone.',
        )}
        confirmLabel={tr('Delete room')}
        cancelLabel={tr('Cancel')}
        variant="destructive"
        isLoading={busy === 'delete'}
        onConfirm={() => void deleteRoom()}
      />
    </AdminShell>
  );
}

function RoomSummary({ room }: { room: AdminRoom }) {
  const tr = useT();
  const percent = Math.round(percentOf(room.spentUsd, room.budgetTotalUsd));

  const items = [
    { label: tr('Leader'), value: room.leader || '–' },
    {
      label: room.status === 'active' ? tr('Ends') : tr('Closed since'),
      value: formatDateTime(
        room.status === 'active' ? room.endsAt : Math.min(room.closedAt ?? room.endsAt, room.endsAt),
      ),
    },
    {
      label: tr('Spend'),
      value: `${tr('{spent} of {limit}', { spent: formatUsd(room.spentUsd), limit: formatUsd(room.budgetTotalUsd) })} (${percent}\u00a0%)`,
    },
    { label: tr('Per person'), value: formatUsd(room.budgetPersonUsd) },
    { label: tr('People'), value: String(room.participantCount) },
    { label: tr('Shared'), value: String(room.shareCount) },
  ];

  return (
    <div className="flex flex-col gap-3">
      {room.status === 'closed' && room.deleteAt && (
        <p role="status" className="rounded-md border border-yellow-500/30 bg-yellow-500/5 px-3 py-2 text-sm">
          {tr('Closed. Room and data will be deleted on {date}.', { date: formatDateTime(room.deleteAt) })}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.label} className={classNames(cardClass, 'p-3')}>
            <dt className="text-xs text-bolt-elements-textSecondary">{item.label}</dt>
            <dd className="mt-0.5 break-words text-sm font-medium">{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
