import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'react-toastify';
import { AdminShell, ErrorState, LoadingState } from './AdminUi';
import { RoomForm } from './RoomForm';
import { adminRequest } from './api';
import { duplicateToForm, emptyRoomForm, formToPayload, type RoomFormValues } from './room-form';
import { useAdminRoom } from './useAdminRoom';
import type { AdminRoom } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';

/**
 * /admin/rooms/new and /admin/rooms/new?from=<id> (duplicate). A duplicate
 * copies all settings except password, link and data (FR-04); the server
 * creates a new password and slug.
 */
export function RoomCreate({ fromId }: { fromId?: string }) {
  const tr = useT();
  const navigate = useNavigate();
  const source = useAdminRoom(fromId);
  const blank = useMemo(() => emptyRoomForm(), []);

  async function create(values: RoomFormValues) {
    const { room } = await adminRequest<{ room: AdminRoom }>('/api/classroom/admin/rooms', {
      method: 'POST',
      body: formToPayload(values, { includeEndsAt: true }),
    });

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

  if (fromId && source.state.status !== 'ready') {
    return (
      <AdminShell title={title} back={back}>
        {source.state.status === 'loading' ? (
          <LoadingState />
        ) : (
          <ErrorState message={source.state.message} onRetry={() => void source.reload()} />
        )}
      </AdminShell>
    );
  }

  const initial = fromId && source.state.status === 'ready' ? duplicateToForm(source.state.room) : blank;

  return (
    <AdminShell title={title} back={back}>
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
