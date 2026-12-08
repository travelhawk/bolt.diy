import { useStore } from '@nanostores/react';
import { useParticipant } from './classroom-chat';
import { setShowCode, showCodeStore } from '~/lib/classroom/simple-view';
import { useT } from '~/lib/i18n';

/** True while the workbench shows only the preview (participants, FR-18). */
export function useSimpleView(): boolean {
  const participant = useParticipant();
  const showCode = useStore(showCodeStore);

  return participant !== null && !showCode;
}

/** "Show code" / "Hide code" in the workbench header. Renders nothing outside participant mode. */
export function ShowCodeToggle({ onShowCode }: { onShowCode?: () => void }) {
  const t = useT();
  const participant = useParticipant();
  const showCode = useStore(showCodeStore);

  if (!participant) {
    return null;
  }

  return (
    <button
      type="button"
      aria-pressed={showCode}
      onClick={() => {
        setShowCode(!showCode);

        if (!showCode) {
          onShowCode?.();
        }
      }}
      className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-bolt-elements-background-depth-2 hover:bg-bolt-elements-background-depth-3 transition-colors text-bolt-elements-item-contentDefault"
    >
      <span className={showCode ? 'i-ph:eye-slash' : 'i-ph:code'} />
      <span>{showCode ? t('Hide code') : t('Show code')}</span>
    </button>
  );
}
