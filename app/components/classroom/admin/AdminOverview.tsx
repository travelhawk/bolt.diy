import { useCallback, useEffect, useState } from 'react';
import {
  AdminShell,
  cardClass,
  EmptyBlock,
  ErrorState,
  LoadingState,
  primaryButtonClass,
  SpendBar,
  StatusBadge,
} from './AdminUi';
import { adminRequest, errorMessage, LOGIN_PATH } from './api';
import { formatMonth } from './room-form';
import { Button } from '~/components/ui/Button';
import type { AdminOverview as Overview, AdminRoom } from '~/lib/classroom/types';
import { formatDateTime, formatUsd, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: Overview };

export async function logoutAdmin() {
  try {
    await adminRequest('/api/classroom/admin/logout', { method: 'POST' });
  } catch {
    // The cookie may already be gone; the login page is the right place either way.
  }

  window.location.assign(LOGIN_PATH);
}

export function NewRoomButton() {
  const tr = useT();

  return (
    <a
      href="/admin/rooms/new"
      className={classNames(
        primaryButtonClass,
        'inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors',
      )}
    >
      <span className="i-ph:plus" aria-hidden="true" />
      {tr('New room')}
    </a>
  );
}

/** /admin: month spend vs. MONTHLY_BUDGET and all rooms (FR-05, FR-09, FR-14). */
export function AdminOverview() {
  const tr = useT();
  const [state, setState] = useState<State>({ status: 'loading' });

  const load = useCallback(async () => {
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));

    try {
      const data = await adminRequest<Overview>('/api/classroom/admin/overview');
      setState({ status: 'ready', data });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AdminShell
      title={tr('Rooms')}
      actions={
        <>
          <NewRoomButton />
          <Button variant="outline" onClick={() => void logoutAdmin()}>
            <span className="i-ph:sign-out mr-1.5" aria-hidden="true" />
            {tr('Sign out')}
          </Button>
        </>
      }
    >
      {state.status === 'loading' && <LoadingState />}
      {state.status === 'error' && <ErrorState message={state.message} onRetry={() => void load()} />}
      {state.status === 'ready' && (
        <div className="flex flex-col gap-6">
          <GlobalSpend data={state.data} />
          {state.data.rooms.length === 0 ? (
            <EmptyBlock icon="i-ph:door" title={tr('No rooms yet. Create a room for your next session.')}>
              <NewRoomButton />
            </EmptyBlock>
          ) : (
            <RoomList rooms={state.data.rooms} />
          )}
        </div>
      )}
    </AdminShell>
  );
}

function GlobalSpend({ data }: { data: Overview }) {
  const tr = useT();
  const { global } = data;
  const label = tr('Monthly spend {month}', { month: formatMonth(data.month) });

  return (
    <section className={classNames(cardClass, 'p-4')} aria-label={label}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-bolt-elements-textSecondary">{label}</h2>
        <p className="text-sm">
          <span className="font-semibold">{formatUsd(global.spent)}</span>{' '}
          <span className="text-bolt-elements-textSecondary">
            {tr('of {limit}', { limit: formatUsd(global.limit) })}
          </span>
        </p>
      </div>
      <SpendBar spent={global.spent} limit={global.limit} label={label} />
      {global.blocked && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-500">
          <span className="i-ph:warning-circle mt-0.5 shrink-0" aria-hidden="true" />
          {tr('The monthly budget is used up. AI requests are blocked in all rooms until next month.')}
        </p>
      )}
    </section>
  );
}

function RoomList({ rooms }: { rooms: AdminRoom[] }) {
  const tr = useT();

  return (
    <ul className="flex flex-col gap-3">
      {rooms.map((room) => (
        <li key={room.id}>
          <a
            href={`/admin/rooms/${encodeURIComponent(room.id)}`}
            className={classNames(
              cardClass,
              'flex flex-col gap-3 p-4 transition-colors hover:border-bolt-elements-borderColorActive sm:flex-row sm:items-center sm:gap-6',
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate font-medium">{room.name}</span>
                <StatusBadge status={room.status} />
              </div>
              <p className="mt-1 text-xs text-bolt-elements-textSecondary">
                {[
                  room.leader,
                  room.participantCount === 1 ? tr('1 person') : tr('{count} people', { count: room.participantCount }),
                  room.status === 'active'
                    ? tr('until {date}', { date: formatDateTime(room.endsAt) })
                    : tr('closed {date}', {
                        date: formatDateTime(Math.min(room.closedAt ?? room.endsAt, room.endsAt)),
                      }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="w-full sm:w-56">
              <p className="mb-1 text-right text-xs text-bolt-elements-textSecondary">
                {tr('{spent} of {limit}', { spent: formatUsd(room.spentUsd), limit: formatUsd(room.budgetTotalUsd) })}
              </p>
              <SpendBar
                spent={room.spentUsd}
                limit={room.budgetTotalUsd}
                label={tr('Spend in {room}', { room: room.name })}
              />
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}
