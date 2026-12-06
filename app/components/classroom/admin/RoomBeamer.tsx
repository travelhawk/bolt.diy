import { useEffect, useState } from 'react';
import { ErrorState, LoadingState } from './AdminUi';
import { RoomQr } from './RoomAccess';
import { useAdminRoom } from './useAdminRoom';
import { useT } from '~/lib/i18n';

/** Link without protocol, easier to type from the back of the room. */
export function displayLink(url: string) {
  return url.replace(/^https?:\/\//, '');
}

/**
 * /admin/rooms/:id/beamer (FR-06): QR code, link, password and room name, big
 * and high-contrast for a projector. Light background on purpose: QR scanners
 * and projectors work best with dark on light.
 */
export function RoomBeamer({ roomId }: { roomId: string }) {
  const tr = useT();
  const { state, reload } = useAdminRoom(roomId);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);

    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }

  if (state.status !== 'ready') {
    return (
      <div className="flex min-h-full w-full items-center justify-center bg-white p-6 text-black">
        {state.status === 'loading' ? (
          <LoadingState />
        ) : (
          <ErrorState message={state.message} onRetry={() => void reload()} />
        )}
      </div>
    );
  }

  const { room } = state;

  return (
    <div className="relative flex min-h-full w-full flex-col items-center justify-center gap-[3vh] overflow-auto bg-white px-[4vw] py-[4vh] text-black">
      <div className="absolute right-4 top-4 flex gap-2 print:hidden">
        <button
          type="button"
          onClick={toggleFullscreen}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100"
        >
          <span className={fullscreen ? 'i-ph:arrows-in' : 'i-ph:arrows-out'} aria-hidden="true" />
          {fullscreen ? tr('Exit full screen') : tr('Full screen')}
        </button>
      </div>

      <h1 className="max-w-full break-words text-center text-[clamp(2rem,6vh,5rem)] font-bold leading-tight">
        {room.name}
      </h1>

      <div className="flex w-full flex-col items-center justify-center gap-[4vw] lg:flex-row">
        <RoomQr value={room.joinUrl} className="w-[min(60vh,80vw)] shadow-none lg:w-[min(62vh,42vw)]" />

        <div className="flex min-w-0 flex-col items-center gap-[3vh] text-center lg:items-start lg:text-left">
          <div className="min-w-0">
            <p className="text-[clamp(1rem,2.6vh,2rem)] font-medium uppercase tracking-wide text-gray-600">
              {tr('Link')}
            </p>
            <p className="break-all font-mono text-[clamp(1.25rem,4.2vh,3.5rem)] font-semibold leading-tight">
              {displayLink(room.joinUrl)}
            </p>
          </div>
          <div>
            <p className="text-[clamp(1rem,2.6vh,2rem)] font-medium uppercase tracking-wide text-gray-600">
              {tr('Password')}
            </p>
            <p className="break-all font-mono text-[clamp(2rem,8vh,6rem)] font-bold leading-tight">
              {room.password || '–'}
            </p>
          </div>
          {room.status === 'closed' && (
            <p className="rounded-md bg-red-100 px-4 py-2 text-[clamp(1rem,3vh,2rem)] font-semibold text-red-700">
              {tr('This room is closed.')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
