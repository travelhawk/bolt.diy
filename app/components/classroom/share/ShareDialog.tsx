import { useEffect, useRef, useState } from 'react';
import type { CollectedShareFiles } from './collect-files';
import { postShare } from './share-api';
import { Button } from '~/components/ui/Button';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import { Input } from '~/components/ui/Input';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

export const SHARE_TITLE_MAX = 120;

type ShareState =
  | { step: 'confirm' }
  | { step: 'sending' }
  | { step: 'done'; url: string; taskId: string | null }
  | { step: 'error'; message: string };

/** A task the project can be assigned to (FR-17). */
export interface ShareTaskOption {
  id: string;
  title: string;
}

export interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTitle: string;
  collectFiles: () => Promise<CollectedShareFiles>;
  share?: typeof postShare;

  /** Released tasks of the room; with none, no task choice is shown. */
  tasks?: ShareTaskOption[];

  /** Preselected task: the one last taken over in this project. */
  initialTaskId?: string | null;
}

/** "Teilen" dialog: public notice + title → upload → link with copy button (FR-11). */
export function ShareDialog({
  open,
  onOpenChange,
  defaultTitle,
  collectFiles,
  share = postShare,
  tasks = [],
  initialTaskId = null,
}: ShareDialogProps) {
  const t = useT();
  const [state, setState] = useState<ShareState>({ step: 'confirm' });
  const [title, setTitle] = useState(defaultTitle);
  const [taskId, setTaskId] = useState('');
  const [copied, setCopied] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setState({ step: 'confirm' });
      setTitle(defaultTitle.slice(0, SHARE_TITLE_MAX));
      setTaskId(initialTaskId && tasks.some((task) => task.id === initialTaskId) ? initialTaskId : '');
      setCopied(false);
    } else {
      controllerRef.current?.abort();
    }

    // Tasks refresh in the background; only opening the dialog resets the choice.
  }, [open, defaultTitle, initialTaskId]);

  /*
   * A chosen task withdrawn while the dialog is open drops out of the list.
   * Fall back to "Ohne Aufgabe", so the share goes out with what the select shows.
   */
  useEffect(() => {
    if (state.step === 'confirm' && taskId && !tasks.some((task) => task.id === taskId)) {
      setTaskId('');
    }
  }, [tasks, taskId, state.step]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const submit = async () => {
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setState({ step: 'sending' });

    try {
      const collected = await collectFiles();

      if (collected.fileCount === 0) {
        setState({ step: 'error', message: t('The project has no files to share.') });
        return;
      }

      const result = await share({
        title: title.trim(),
        files: collected.files,
        taskId: taskId || null,
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      setState(
        result.ok
          ? { step: 'done', url: result.url, taskId: result.taskId ?? null }
          : { step: 'error', message: result.message },
      );
    } catch {
      if (!controller.signal.aborted) {
        setState({ step: 'error', message: t('Sharing did not work. Please try again.') });
      }
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      {open && (
        <Dialog className="max-w-[calc(100vw-2rem)]" onClose={() => onOpenChange(false)}>
          <div className="p-6 flex flex-col gap-4 bg-bolt-elements-background-depth-1 rounded-lg">
            <div>
              <DialogTitle>
                <span className="i-ph:share-network" aria-hidden="true" />
                {t('Share project')}
              </DialogTitle>
              <DialogDescription>
                {state.step === 'done'
                  ? t('Your link is ready. Later changes need a new share.')
                  : t('Visible to anyone with the link.')}
              </DialogDescription>
            </div>

            {(state.step === 'confirm' || state.step === 'sending') && (
              <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <label className="flex flex-col gap-1.5 text-sm text-bolt-elements-textSecondary">
                  {t('Title')}
                  <Input
                    value={title}
                    maxLength={SHARE_TITLE_MAX}
                    onChange={(event) => setTitle(event.target.value)}
                    disabled={state.step === 'sending'}
                    placeholder={t('Untitled project')}
                    className="text-bolt-elements-textPrimary border-bolt-elements-borderColor"
                    autoFocus
                  />
                </label>
                {tasks.length > 0 && (
                  <label className="flex flex-col gap-1.5 text-sm text-bolt-elements-textSecondary">
                    {t('Task')}
                    <select
                      value={taskId}
                      onChange={(event) => setTaskId(event.target.value)}
                      disabled={state.step === 'sending'}
                      className="h-10 w-full min-w-0 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-3 text-sm text-bolt-elements-textPrimary"
                    >
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                      <option value="">{t('Without task')}</option>
                    </select>
                  </label>
                )}
                <div className="flex items-start gap-2 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-3 text-sm text-bolt-elements-textSecondary">
                  <span className="i-ph:globe-hemisphere-west mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{t('Code and preview become public. Do not share passwords or personal data.')}</span>
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                    {t('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={state.step === 'sending'}
                    className="bg-accent-700 text-accent-on hover:!bg-accent-800 dark:bg-accent-500 dark:hover:!bg-accent-600 gap-2"
                  >
                    {state.step === 'sending' && <span className="i-svg-spinners:90-ring-with-bg" aria-hidden="true" />}
                    {state.step === 'sending' ? t('Sharing…') : t('Share publicly')}
                  </Button>
                </div>
              </form>
            )}

            {state.step === 'done' && (
              <div className="flex flex-col gap-3">
                {tasks.length > 0 && (
                  <p className="flex items-center gap-1.5 text-sm text-bolt-elements-textSecondary">
                    <span className="i-ph:clipboard-text shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">
                      {t('Task: {title}', {
                        title: tasks.find((task) => task.id === state.taskId)?.title ?? t('Without task'),
                      })}
                    </span>
                  </p>
                )}
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={state.url}
                    aria-label={t('Link')}
                    onFocus={(event) => event.currentTarget.select()}
                    className="text-bolt-elements-textPrimary border-bolt-elements-borderColor"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5 shrink-0"
                    onClick={() => void copy(state.url)}
                  >
                    <span className={classNames(copied ? 'i-ph:check' : 'i-ph:copy')} aria-hidden="true" />
                    {copied ? t('Copied') : t('Copy')}
                  </Button>
                </div>
                <div className="flex justify-end gap-2">
                  <a
                    href={state.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-sm text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-2"
                  >
                    <span className="i-ph:arrow-square-out" aria-hidden="true" />
                    {t('Open')}
                  </a>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    {t('Done')}
                  </Button>
                </div>
              </div>
            )}

            {state.step === 'error' && (
              <div className="flex flex-col gap-4">
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-sm text-bolt-elements-textPrimary"
                >
                  <span className="i-ph:warning-circle mt-0.5 shrink-0 text-red-500" aria-hidden="true" />
                  <span>{state.message}</span>
                </p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                    {t('Close')}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setState({ step: 'confirm' })}>
                    {t('Try again')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </DialogRoot>
  );
}
