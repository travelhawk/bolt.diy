import type { WebContainer, WebContainerProcess } from '@webcontainer/api';
import { useEffect, useState } from 'react';
import type { SharedFiles } from '~/lib/classroom/types';
import { buildSnapshotTree, filesToSnapshotFileMap } from '~/lib/persistence/chat-snapshot';
import type { FileMap } from '~/lib/stores/files';
import { workbenchStore } from '~/lib/stores/workbench';
import { webcontainer } from '~/lib/webcontainer';
import { hasUsedWorkspace, markWorkspaceUsed } from '~/lib/webcontainer/workspace-usage';
import { WORK_DIR } from '~/utils/constants';
import { detectProjectCommands } from '~/utils/projectCommands';

/*
 * Runs a shared project in this browser's own WebContainer (FR-11): mount
 * the files, install, start. The preview is picked up by PreviewsStore from
 * the container's `server-ready` events. Nothing is written back anywhere.
 */

export type RuntimePhase = 'booting' | 'installing' | 'starting' | 'no-start' | 'failed' | 'unsupported';

export interface RuntimeState {
  phase: RuntimePhase;
  log: string[];
}

const BOOT_TIMEOUT_MS = 60_000;
const MAX_LOG_LINES = 200;

const PREFERRED_FILES = [
  'index.html',
  'src/App.tsx',
  'src/App.jsx',
  'src/App.vue',
  'src/main.tsx',
  'src/main.ts',
  'src/main.js',
  'README.md',
  'package.json',
];

const ANSI_PATTERN = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;

/** Strip terminal escape codes and keep the visible text of each line. */
export function cleanLogChunk(chunk: string): string[] {
  return chunk
    .replace(ANSI_PATTERN, '')
    .split('\n')
    .map((line) => line.split('\r').filter(Boolean).at(-1) ?? '')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
}

/** First file to open in the code view. */
export function pickInitialFile(paths: string[]): string | undefined {
  for (const preferred of PREFERRED_FILES) {
    if (paths.includes(preferred)) {
      return preferred;
    }
  }

  return [...paths].sort()[0];
}

/** Show the shared files in the code view right away (also when no WebContainer can boot). */
export function showSharedFiles(files: SharedFiles): FileMap {
  const fileMap = filesToSnapshotFileMap(files);
  workbenchStore.files.set(fileMap);
  workbenchStore.setDocuments(fileMap);

  const initial = pickInitialFile(Object.keys(files).filter((path) => !files[path].isBinary));

  if (initial) {
    workbenchStore.setSelectedFile(`${WORK_DIR}/${initial}`);
  }

  return fileMap;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function clearWorkdir(container: WebContainer) {
  if (!hasUsedWorkspace(container)) {
    return;
  }

  for (const entry of await container.fs.readdir('.')) {
    await container.fs.rm(entry, { recursive: true });
  }
}

export function useSharedProjectRuntime(files: SharedFiles | undefined): RuntimeState {
  const [state, setState] = useState<RuntimeState>({ phase: 'booting', log: [] });

  useEffect(() => {
    if (!files) {
      return undefined;
    }

    let cancelled = false;

    const processes: WebContainerProcess[] = [];

    const setPhase = (phase: RuntimePhase) => {
      if (!cancelled) {
        setState((previous) => ({ ...previous, phase }));
      }
    };

    const appendLog = (chunk: string) => {
      const lines = cleanLogChunk(chunk);

      if (!cancelled && lines.length > 0) {
        setState((previous) => ({ ...previous, log: [...previous.log, ...lines].slice(-MAX_LOG_LINES) }));
      }
    };

    const run = async (container: WebContainer, command: string) => {
      const child = await container.spawn('jsh', ['-c', command]);
      processes.push(child);
      void child.output.pipeTo(new WritableStream({ write: appendLog })).catch(() => undefined);

      return child;
    };

    setState({ phase: 'booting', log: [] });

    const fileMap = showSharedFiles(files);

    void (async () => {
      let container: WebContainer;

      try {
        container = await withTimeout(webcontainer, BOOT_TIMEOUT_MS);
      } catch {
        setPhase('unsupported');
        return;
      }

      try {
        await clearWorkdir(container);

        if (cancelled) {
          return;
        }

        const { tree, restoredFiles } = buildSnapshotTree(Object.entries(fileMap), container.workdir);
        markWorkspaceUsed(container);
        await container.mount(tree);

        if (cancelled) {
          return;
        }

        /* Set again: the file store's start-up cleanup may have dropped paths in the meantime. */
        workbenchStore.files.set(restoredFiles);

        const commands = await detectProjectCommands(
          Object.entries(files)
            .filter(([, file]) => !file.isBinary)
            .map(([path, file]) => ({ path, content: file.content })),
        );

        if (cancelled) {
          return;
        }

        if (!commands.startCommand) {
          setPhase('no-start');
          return;
        }

        if (commands.setupCommand) {
          setPhase('installing');
          appendLog(`$ ${commands.setupCommand}\n`);

          const exitCode = await (await run(container, commands.setupCommand)).exit;

          if (cancelled) {
            return;
          }

          if (exitCode !== 0) {
            setPhase('failed');
            return;
          }
        }

        setPhase('starting');
        appendLog(`$ ${commands.startCommand}\n`);

        const exitCode = await (await run(container, commands.startCommand)).exit;

        /* A dev server keeps running; an exit means it stopped or crashed. */
        if (!cancelled && exitCode !== 0) {
          setPhase('failed');
        }
      } catch (error) {
        if (!cancelled) {
          appendLog(error instanceof Error ? error.message : String(error));
          setPhase('failed');
        }
      }
    })();

    return () => {
      cancelled = true;

      for (const child of processes) {
        try {
          child.kill();
        } catch {
          // already stopped
        }
      }
    };
  }, [files]);

  return state;
}
