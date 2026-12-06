import { useCallback, useEffect, useState } from 'react';
import { adminRequest, errorMessage } from './api';
import type { AdminRoom } from '~/lib/classroom/types';

export type AdminRoomState =
  | { status: 'loading' }
  | { status: 'error'; message: string; notFound: boolean }
  | { status: 'ready'; room: AdminRoom };

/** Load one room (with password) for the admin pages. */
export function useAdminRoom(roomId: string | undefined) {
  const [state, setState] = useState<AdminRoomState>({ status: 'loading' });

  const load = useCallback(async () => {
    if (!roomId) {
      return;
    }

    setState({ status: 'loading' });

    try {
      const data = await adminRequest<{ room: AdminRoom }>(`/api/classroom/admin/rooms/${encodeURIComponent(roomId)}`);
      setState({ status: 'ready', room: data.room });
    } catch (error) {
      const notFound = typeof error === 'object' && error !== null && (error as { status?: number }).status === 404;
      setState({ status: 'error', message: errorMessage(error), notFound });
    }
  }, [roomId]);

  useEffect(() => {
    void load();
  }, [load]);

  const setRoom = useCallback((room: AdminRoom) => setState({ status: 'ready', room }), []);

  return { state, reload: load, setRoom };
}
