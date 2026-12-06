import { useStore } from '@nanostores/react';
import { useCallback, useMemo, useState } from 'react';
import { ShareDialog } from './ShareDialog';
import { collectShareFiles, hasShareableFiles } from './collect-files';
import { useClassroom } from '~/lib/classroom/hooks';
import { useT } from '~/lib/i18n';
import { description } from '~/lib/persistence/useChatHistory';
import { streamingState } from '~/lib/stores/streaming';
import { workbenchStore } from '~/lib/stores/workbench';
import { webcontainer } from '~/lib/webcontainer';

/**
 * Header "Teilen" button. Only for classroom participants and only once the
 * workbench has files (no running preview needed).
 */
export function ShareButton() {
  const t = useT();
  const classroom = useClassroom();
  const files = useStore(workbenchStore.files);
  const isStreaming = useStore(streamingState);
  const projectTitle = useStore(description);
  const [open, setOpen] = useState(false);

  const canShare = useMemo(() => hasShareableFiles(files), [files]);

  const collectFiles = useCallback(
    () =>
      collectShareFiles(workbenchStore.files.get(), {
        readBinary: async (path) => (await webcontainer).fs.readFile(path),
      }),
    [],
  );

  if (classroom?.mode !== 'participant' || !canShare) {
    return null;
  }

  const defaultTitle = projectTitle?.trim() || workbenchStore.firstArtifact?.title || '';

  return (
    <>
      <div className="flex border border-bolt-elements-borderColor rounded-md overflow-hidden text-sm">
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={isStreaming}
          title={isStreaming ? t('Wait until the AI is done, then share.') : t('Share project')}
          className="rounded-md items-center justify-center [&:is(:disabled,.disabled)]:cursor-not-allowed [&:is(:disabled,.disabled)]:opacity-60 px-3 py-1.5 text-xs bg-accent-500 text-white hover:text-bolt-elements-item-contentAccent [&:not(:disabled,.disabled)]:hover:bg-bolt-elements-button-primary-backgroundHover outline-accent-500 flex gap-1.5"
        >
          <span className="i-ph:share-network" aria-hidden="true" />
          <span>{t('Share')}</span>
        </button>
      </div>
      <ShareDialog open={open} onOpenChange={setOpen} defaultTitle={defaultTitle} collectFiles={collectFiles} />
    </>
  );
}
