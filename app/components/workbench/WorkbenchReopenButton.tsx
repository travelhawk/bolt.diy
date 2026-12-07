import type { MouseEventHandler } from 'react';
import { useT } from '~/lib/i18n';

export function WorkbenchReopenButton({ onClick }: { onClick: MouseEventHandler<HTMLButtonElement> }) {
  const t = useT();

  return (
    <button
      type="button"
      aria-label={t('Open workbench')}
      title={t('Open workbench')}
      onClick={onClick}
      className="fixed top-[calc(var(--header-height)+1.2rem)] right-6 z-workbench flex items-center gap-2 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-2 text-sm text-bolt-elements-textPrimary shadow-sm transition-colors hover:bg-bolt-elements-background-depth-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-500"
    >
      <span className="i-ph:sidebar-simple text-base" aria-hidden="true" />
      {t('Open workbench')}
    </button>
  );
}
