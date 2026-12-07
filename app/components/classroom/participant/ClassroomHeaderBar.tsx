import { useState } from 'react';
import { toast } from 'react-toastify';
import { BudgetBar } from './BudgetBar';
import { TasksButton } from './TasksPanel';
import { useParticipant } from './classroom-chat';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/** Leave the room: clear the participant cookie, then go back to the join page. */
export async function leaveRoom(slug: string, navigate: (url: string) => void = (url) => window.location.assign(url)) {
  const response = await fetch('/api/classroom/leave', { method: 'POST', credentials: 'same-origin' });

  if (!response.ok) {
    throw new Error(`leave failed: ${response.status}`);
  }

  navigate(`/r/${encodeURIComponent(slug)}`);
}

/** Header strip for participants: room, name, tasks, remaining budget, leave. Renders nothing outside participant mode. */
export function ClassroomHeaderBar() {
  const t = useT();
  const session = useParticipant();
  const [leaving, setLeaving] = useState(false);

  if (!session) {
    return null;
  }

  const { room, participant, budget } = session;
  const closed = room.status === 'closed';

  const onLeave = async () => {
    setLeaving(true);

    try {
      await leaveRoom(room.slug);
    } catch {
      setLeaving(false);
      toast.error(t('Could not leave the room. Please try again.'));
    }
  };

  return (
    <div className="ml-auto flex items-center gap-2 sm:gap-3 pl-3 min-w-0 shrink-0" data-testid="classroom-header-bar">
      <div className="hidden md:flex flex-col min-w-0 text-right leading-tight">
        <span className="text-sm font-medium text-bolt-elements-textPrimary truncate max-w-[12rem]" title={room.name}>
          {room.name}
        </span>
        <span className="text-xs text-bolt-elements-textSecondary truncate max-w-[12rem]" title={participant.name}>
          {participant.name}
        </span>
      </div>
      <TasksButton roomId={room.id} />
      {closed ? (
        <span
          role="status"
          className="text-xs px-2 py-1 rounded-md bg-red-500/10 text-red-600 dark:text-red-400 whitespace-nowrap"
        >
          {t('Room closed')}
        </span>
      ) : (
        <BudgetBar budget={budget} />
      )}
      <button
        type="button"
        onClick={onLeave}
        disabled={leaving}
        className={classNames(
          'flex items-center gap-1 rounded-md px-2 py-1 text-xs',
          'text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary',
          'hover:bg-bolt-elements-item-backgroundActive transition-colors',
          'disabled:opacity-60 disabled:cursor-wait',
        )}
        title={t('Leave room')}
      >
        <span className={leaving ? 'i-ph:spinner animate-spin' : 'i-ph:sign-out'} />
        <span className="hidden sm:inline">{t('Leave')}</span>
      </button>
    </div>
  );
}
