import { useStore } from '@nanostores/react';
import { useCallback, useMemo, useState } from 'react';
import { ShareDialog, type ShareTaskOption } from './ShareDialog';
import { collectShareFiles, hasShareableFiles } from './collect-files';
import { getTakenTask, roomTasksStore } from '~/components/classroom/participant/room-tasks';
import { useClassroom } from '~/lib/classroom/hooks';
import { useT } from '~/lib/i18n';
import { chatId, description } from '~/lib/persistence/useChatHistory';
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
  const currentChatId = useStore(chatId);
  const roomTasks = useStore(roomTasksStore);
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

  /*
   * FR-17: preselect the task last taken over in this project. A task that was
   * withdrawn since then keeps its assignment, so it stays selectable. A task
   * taken over in another room is ignored.
   */
  const taken = open ? getTakenTask(currentChatId, classroom.room.id) : null;
  const taskOptions: ShareTaskOption[] = roomTasks.tasks.map((task) => ({ id: task.id, title: task.title }));

  if (taken && !taskOptions.some((task) => task.id === taken.id)) {
    taskOptions.push(taken);
  }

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
      <ShareDialog
        open={open}
        onOpenChange={setOpen}
        defaultTitle={defaultTitle}
        collectFiles={collectFiles}
        tasks={taskOptions}
        initialTaskId={taken?.id ?? null}
      />
    </>
  );
}
