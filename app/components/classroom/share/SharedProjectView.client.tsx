import { useStore } from '@nanostores/react';
import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { SharedNotFound, SharedStatus } from './SharedStates';
import { remixSharedProject } from './remix';
import { fetchSharedProject } from './share-api';
import { useSharedProjectRuntime, type RuntimeState } from './useSharedProjectRuntime';
import { downloadShareZip } from './zip';
import { Button } from '~/components/ui/Button';
import { EditorPanel } from '~/components/workbench/EditorPanel';
import { Preview } from '~/components/workbench/Preview';
import { useClassroom } from '~/lib/classroom/hooks';
import type { SharedProject } from '~/lib/classroom/types';
import { formatDateTime, useT } from '~/lib/i18n';
import { db } from '~/lib/persistence';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';

type LoadState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; project: SharedProject };

type Tab = 'preview' | 'code';

export interface SharedProjectViewProps {
  id: string;
  present: boolean;
}

/** /s/:id — read-only view of a shared project with its own live preview (FR-11/12/13). */
export function SharedProjectView({ id, present }: SharedProjectViewProps) {
  const t = useT();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    void fetchSharedProject(id, controller.signal).then((result) => {
      if (controller.signal.aborted) {
        return;
      }

      if (result.ok) {
        setState({ status: 'ready', project: result.project });
      } else if (result.status === 404) {
        setState({ status: 'not-found' });
      } else {
        setState({ status: 'error', message: result.message });
      }
    });

    return () => controller.abort();
  }, [id, attempt]);

  if (state.status === 'loading') {
    return <SharedStatus icon="loading" title={t('Loading project…')} />;
  }

  if (state.status === 'not-found') {
    return <SharedNotFound />;
  }

  if (state.status === 'error') {
    return (
      <SharedStatus icon="error" title={t('The project could not be loaded.')} message={state.message}>
        <Button variant="outline" onClick={() => setAttempt((value) => value + 1)}>
          {t('Try again')}
        </Button>
      </SharedStatus>
    );
  }

  return <SharedProjectWorkspace project={state.project} present={present} />;
}

function SharedProjectWorkspace({ project, present }: { project: SharedProject; present: boolean }) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('preview');
  const runtime = useSharedProjectRuntime(project.files);

  return (
    <div className="flex flex-col h-full w-full bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary">
      {!present && <SharedHeader project={project} />}

      <div
        role="tablist"
        aria-label={t('View')}
        className="md:hidden flex gap-1 p-2 border-b border-bolt-elements-borderColor bg-bolt-elements-background-depth-2"
      >
        {(['preview', 'code'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={classNames(
              'flex-1 h-9 rounded-md text-sm font-medium transition-colors',
              tab === value
                ? 'bg-bolt-elements-item-backgroundAccent text-bolt-elements-item-contentAccent'
                : 'text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3',
            )}
          >
            {value === 'preview' ? t('Preview') : t('Code')}
          </button>
        ))}
      </div>

      <main className="flex-1 min-h-0 flex flex-col md:flex-row">
        <section
          aria-label={t('Preview')}
          className={classNames(
            'min-h-0 min-w-0 flex-1 flex-col md:border-r border-bolt-elements-borderColor',
            tab === 'preview' ? 'flex' : 'hidden md:flex',
          )}
        >
          <SharedPreview runtime={runtime} />
        </section>
        <section
          aria-label={t('Code')}
          className={classNames('min-h-0 min-w-0 flex-1 flex-col', tab === 'code' ? 'flex' : 'hidden md:flex')}
        >
          <SharedCode />
        </section>
      </main>
    </div>
  );
}

function SharedHeader({ project }: { project: SharedProject }) {
  const t = useT();
  const classroom = useClassroom();
  const [isRemixing, setIsRemixing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  const canRemix = classroom?.mode === 'participant' && classroom.room.slug === project.roomSlug;

  const remix = async () => {
    if (!db) {
      toast.error(t('Your browser does not allow saving projects. Turn off private mode and try again.'));
      return;
    }

    setIsRemixing(true);

    try {
      const urlId = await remixSharedProject(db, project);

      /* Full page load: the shared project's processes stop and the copy starts fresh. */
      window.location.assign(`/chat/${urlId}`);
    } catch {
      toast.error(t('Remix did not work. Please try again.'));
      setIsRemixing(false);
    }
  };

  const zip = async () => {
    setIsZipping(true);

    try {
      await downloadShareZip(project.title, project.files);
    } catch {
      toast.error(t('The ZIP file could not be created. Please try again.'));
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 min-h-[var(--header-height)] border-b border-bolt-elements-borderColor bg-bolt-elements-background-depth-1">
      <a href="/" className="shrink-0" aria-label={t('Home')}>
        <img src="/logo-light-styled.png" alt="" className="w-[72px] inline-block dark:hidden" />
        <img src="/logo-dark-styled.png" alt="" className="w-[72px] hidden dark:inline-block" />
      </a>
      <div className="min-w-0 flex-1 basis-40">
        <h1 className="text-base font-semibold truncate">{project.title}</h1>
        <p className="text-xs text-bolt-elements-textSecondary truncate">
          {project.authorName
            ? t('by {name} · {time}', { name: project.authorName, time: formatDateTime(project.createdAt) })
            : formatDateTime(project.createdAt)}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {canRemix ? (
          <Button
            onClick={() => void remix()}
            disabled={isRemixing}
            className="gap-1.5 bg-accent-700 text-white hover:bg-accent-800"
            size="sm"
          >
            <span className={isRemixing ? 'i-svg-spinners:90-ring-with-bg' : 'i-ph:git-fork'} aria-hidden="true" />
            {t('Remix')}
          </Button>
        ) : (
          <a
            href={`/r/${encodeURIComponent(project.roomSlug)}?next=${encodeURIComponent(`/s/${project.id}`)}`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-bolt-elements-borderColor hover:bg-bolt-elements-background-depth-2"
          >
            <span className="i-ph:sign-in" aria-hidden="true" />
            {t('Join to remix')}
          </a>
        )}
        <Button variant="outline" size="sm" onClick={() => void zip()} disabled={isZipping} className="gap-1.5">
          <span className={isZipping ? 'i-svg-spinners:90-ring-with-bg' : 'i-ph:download-simple'} aria-hidden="true" />
          {t('ZIP')}
        </Button>
      </div>
    </header>
  );
}

function SharedPreview({ runtime }: { runtime: RuntimeState }) {
  const t = useT();
  const previews = useStore(workbenchStore.previews);

  if (previews.length > 0) {
    return <Preview readOnly />;
  }

  const lastLine = runtime.log.at(-1);

  const content: Record<RuntimeState['phase'], { icon: 'loading' | 'error' | 'info'; title: string; hint?: string }> = {
    booting: { icon: 'loading', title: t('Starting the preview…') },
    installing: { icon: 'loading', title: t('Installing packages…'), hint: t('This can take a minute.') },
    starting: { icon: 'loading', title: t('Starting the app…') },
    'no-start': { icon: 'info', title: t('This project has no start command. Look at the code.') },
    failed: { icon: 'error', title: t('The preview could not start. Reload the page to try again.') },
    unsupported: {
      icon: 'error',
      title: t('The preview does not run in this browser. Use a current Chrome or Edge.'),
    },
  };

  const view = content[runtime.phase];

  return (
    <SharedStatus icon={view.icon} title={view.title} message={view.hint} compact>
      {lastLine && (
        <details className="w-full max-w-xl text-left">
          <summary className="cursor-pointer text-xs text-bolt-elements-textTertiary truncate" title={lastLine}>
            {lastLine}
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-bolt-elements-background-depth-3 p-2 text-[11px] leading-snug text-bolt-elements-textSecondary whitespace-pre-wrap">
            {runtime.log.join('\n')}
          </pre>
        </details>
      )}
    </SharedStatus>
  );
}

function SharedCode() {
  const files = useStore(workbenchStore.files);
  const selectedFile = useStore(workbenchStore.selectedFile);
  const currentDocument = useStore(workbenchStore.currentDocument);

  return (
    <div className="flex-1 min-h-0">
      <EditorPanel
        files={files}
        editorDocument={currentDocument}
        selectedFile={selectedFile}
        onFileSelect={(filePath) => workbenchStore.setSelectedFile(filePath)}
        readOnly
      />
    </div>
  );
}
