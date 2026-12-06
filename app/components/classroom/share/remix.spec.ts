import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { remixSharedProject } from './remix';
import { buildSnapshotTree, filesToSnapshotFileMap, getRestoredProjectCommands } from '~/lib/persistence/chat-snapshot';
import { getMessagesByUrlIdRaw, getSnapshot, openDatabase } from '~/lib/persistence/db';
import { getMessageText } from '~/lib/persistence/messageMigration';

describe('filesToSnapshotFileMap', () => {
  it('maps relative files under WORK_DIR with folder entries', () => {
    expect(
      filesToSnapshotFileMap({
        'index.html': { content: '<p>hi</p>', isBinary: false },
        'src/assets/logo.png': { content: 'aGk=', isBinary: true },
      }),
    ).toEqual({
      '/home/project/index.html': { type: 'file', content: '<p>hi</p>', isBinary: false },
      '/home/project/src': { type: 'folder' },
      '/home/project/src/assets': { type: 'folder' },
      '/home/project/src/assets/logo.png': { type: 'file', content: 'aGk=', isBinary: true },
    });
  });

  it('accepts a file list, normalises slashes and skips unsafe paths', () => {
    expect(
      filesToSnapshotFileMap([
        { path: '/a//b.txt', content: 'b' },
        { path: '../escape.txt', content: 'x' },
        { path: 'ok/../../x.txt', content: 'x' },
        { path: '', content: 'x' },
      ]),
    ).toEqual({
      '/home/project/a': { type: 'folder' },
      '/home/project/a/b.txt': { type: 'file', content: 'b', isBinary: false },
    });
  });

  it('round-trips through buildSnapshotTree, binary files decoded', () => {
    const fileMap = filesToSnapshotFileMap({ 'img/x.bin': { content: 'AAEC', isBinary: true } });
    const { tree } = buildSnapshotTree(Object.entries(fileMap), '/home/project');
    const img = tree.img as { directory: Record<string, { file: { contents: Uint8Array } }> };

    expect(Array.from(img.directory['x.bin'].file.contents)).toEqual([0, 1, 2]);
  });
});

describe('remixSharedProject', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a new chat with a snapshot of the shared files and leaves the input unchanged', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);

    const db = (await openDatabase())!;

    const files = {
      'package.json': { content: JSON.stringify({ scripts: { dev: 'vite' } }), isBinary: false },
      'src/main.js': { content: 'console.log(1)', isBinary: false },
    };

    const project = { title: 'Wetter-App', authorName: 'Anna', files };
    const before = JSON.stringify(project);

    try {
      const urlId = await remixSharedProject(db, project);
      const chat = await getMessagesByUrlIdRaw(db, urlId);

      expect(chat.description).toBe('Remix von Wetter-App');
      expect(chat.messages).toHaveLength(2);
      expect(chat.messages[0].role).toBe('user');
      expect(getMessageText(chat.messages[1])).toContain('Anna');

      const snapshot = await getSnapshot(db, chat.id);

      expect(snapshot?.preserveMessagesOnRestore).toBe(true);
      expect(snapshot?.chatIndex).toBe(chat.messages[1].id);
      expect(snapshot?.files['/home/project/src/main.js']).toEqual({
        type: 'file',
        content: 'console.log(1)',
        isBinary: false,
      });
      expect(snapshot?.files['/home/project/src']).toEqual({ type: 'folder' });

      // No start action in the messages: the restore detects install + start from the files.
      const commands = await getRestoredProjectCommands(snapshot!, chat.messages);
      expect(commands?.setupCommand).toContain('npm install');
      expect(commands?.startCommand).toBe('npm run dev');

      // A second remix is a separate copy.
      const secondUrlId = await remixSharedProject(db, project);
      expect(secondUrlId).not.toBe(urlId);
      expect(JSON.stringify(project)).toBe(before);
    } finally {
      db.close();
    }
  });
});
