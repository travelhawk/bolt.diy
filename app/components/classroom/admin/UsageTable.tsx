import { useCallback, useEffect, useState } from 'react';
import { cardClass, EmptyBlock, ErrorState, LoadingState } from './AdminUi';
import { adminRequest, errorMessage } from './api';
import { Button } from '~/components/ui/Button';
import type { RoomUsage } from '~/lib/classroom/types';
import { formatUsd, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; usage: RoomUsage };

/** Usage per person plus sum and room total (FR-14). */
export function UsageTable({ roomId }: { roomId: string }) {
  const tr = useT();
  const [state, setState] = useState<State>({ status: 'loading' });

  const load = useCallback(async () => {
    setState({ status: 'loading' });

    try {
      const usage = await adminRequest<RoomUsage>(`/api/classroom/admin/rooms/${encodeURIComponent(roomId)}/usage`);
      setState({ status: 'ready', usage });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, [roomId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === 'loading') {
    return <LoadingState />;
  }

  if (state.status === 'error') {
    return <ErrorState message={state.message} onRetry={() => void load()} />;
  }

  const { room, participants } = state.usage;

  if (participants.length === 0 && room.requests === 0) {
    return <EmptyBlock icon="i-ph:users" title={tr('Nobody has joined yet.')} />;
  }

  const sum = participants.reduce(
    (total, person) => ({ requests: total.requests + person.requests, costUsd: total.costUsd + person.costUsd }),
    { requests: 0, costUsd: 0 },
  );

  return (
    <div className="flex flex-col gap-3">
      <div className={classNames(cardClass, 'overflow-x-auto')}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-bolt-elements-borderColor text-left text-xs text-bolt-elements-textSecondary">
              <th scope="col" className="px-4 py-2 font-medium">
                {tr('Name')}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                {tr('Requests')}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                {tr('Cost')}
              </th>
            </tr>
          </thead>
          <tbody>
            {participants.map((person) => (
              <tr key={person.id} className="border-b border-bolt-elements-borderColor last:border-b-0">
                <td className="break-all px-4 py-2">{person.name}</td>
                <td className="px-4 py-2 text-right tabular-nums">{person.requests}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatUsd(person.costUsd)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-bolt-elements-borderColor font-medium">
            <tr>
              <th scope="row" className="px-4 py-2 text-left">
                {tr('Sum of people')}
              </th>
              <td className="px-4 py-2 text-right tabular-nums">{sum.requests}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatUsd(sum.costUsd)}</td>
            </tr>
            <tr>
              <th scope="row" className="px-4 py-2 text-left">
                {tr('Room total')}
              </th>
              <td className="px-4 py-2 text-right tabular-nums">{room.requests}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatUsd(room.costUsd)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <span className="i-ph:arrow-clockwise mr-1.5" aria-hidden="true" />
          {tr('Refresh')}
        </Button>
      </div>
    </div>
  );
}
