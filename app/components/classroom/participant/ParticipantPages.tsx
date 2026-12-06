import type { ReactNode } from 'react';
import { BrowserSupportHint } from './BrowserSupportHint';
import { JoinForm } from './JoinForm';
import type { ParticipantSession } from './classroom-chat';
import type { JoinPageData } from './join';
import { useT } from '~/lib/i18n';

/** Centered card layout shared by /r/:slug and /start. Works at 390 px. */
export function ParticipantPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-full w-full overflow-y-auto bg-bolt-elements-background-depth-1 px-4 py-10 sm:py-16">
      <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
        <div className="flex justify-center">
          <img src="/logo-light-styled.png" alt="logo" className="w-[110px] inline-block dark:hidden" />
          <img src="/logo-dark-styled.png" alt="logo" className="w-[110px] hidden dark:inline-block" />
        </div>
        <div className="rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-5 sm:p-6 shadow-sm text-bolt-elements-textPrimary">
          {children}
        </div>
      </div>
    </main>
  );
}

function Notice({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center" role="alert">
      <span className={`${icon} text-4xl text-bolt-elements-textTertiary`} />
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-bolt-elements-textSecondary">{text}</p>
    </div>
  );
}

interface JoinPageProps {
  data: JoinPageData;

  /** Existing session (from the root loader), to offer "continue". */
  session: ParticipantSession | null;
  onJoined?: Parameters<typeof JoinForm>[0]['onJoined'];
}

/** /r/:slug: join a room with password and name (FR-07, NFR-08). */
export function JoinPage({ data, session, onJoined }: JoinPageProps) {
  const t = useT();
  const { room } = data;

  if (room.state === 'not_found') {
    return (
      <ParticipantPageShell>
        <Notice
          icon="i-ph:magnifying-glass"
          title={t('Room not found')}
          text={t('Please check the link or scan the QR code again.')}
        />
      </ParticipantPageShell>
    );
  }

  if (room.state === 'error') {
    return (
      <ParticipantPageShell>
        <Notice icon="i-ph:warning" title={t('Something went wrong')} text={t('Please reload the page in a moment.')} />
      </ParticipantPageShell>
    );
  }

  if (room.state === 'closed') {
    return (
      <ParticipantPageShell>
        <Notice icon="i-ph:lock" title={room.name} text={t('This room is closed. Ask the leader for a new link.')} />
      </ParticipantPageShell>
    );
  }

  const sameRoom = session && session.room.slug === data.slug ? session : null;

  return (
    <ParticipantPageShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <p className="text-xs uppercase tracking-wide text-bolt-elements-textTertiary">{t('Join room')}</p>
          <h1 className="text-xl font-semibold break-words">{room.name}</h1>
        </div>

        {sameRoom && (
          <div className="flex flex-col gap-2 rounded-md bg-bolt-elements-background-depth-3 px-3 py-2 text-sm">
            <span>{t('You are already in this room as {name}.', { name: sameRoom.participant.name })}</span>
            <a href="/" className="font-medium text-accent-500 hover:underline">
              {t('Continue to the editor')}
            </a>
          </div>
        )}

        <BrowserSupportHint />
        <JoinForm slug={data.slug} onJoined={onJoined} />
      </div>
    </ParticipantPageShell>
  );
}

/** /start: shown in classroom mode to visitors without a room session. */
export function StartPage() {
  const t = useT();

  return (
    <ParticipantPageShell>
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="i-ph:qr-code text-4xl text-bolt-elements-textTertiary" />
        <h1 className="text-lg font-semibold">{t('Welcome to Code-Raum')}</h1>
        <p className="text-sm text-bolt-elements-textSecondary">
          {t('Please join with the link or QR code of your room.')}
        </p>
        <a href="/admin" className="mt-2 text-xs text-bolt-elements-textTertiary hover:text-bolt-elements-textPrimary">
          {t('Leader login')}
        </a>
      </div>
    </ParticipantPageShell>
  );
}
