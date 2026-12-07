import { describe, expect, it, vi } from 'vitest';
import { bytesToBase64, collectShareFiles, hasShareableFiles, toShareablePath, utf8ByteLength } from './collect-files';
import type { FileMap } from '~/lib/stores/files';

const file = (content: string, isBinary = false) => ({ type: 'file' as const, content, isBinary });

describe('toShareablePath', () => {
  it('strips the workdir and keeps nested paths', () => {
    expect(toShareablePath('/home/project/src/App.tsx')).toBe('src/App.tsx');
    expect(toShareablePath('/home/project/index.html')).toBe('index.html');
  });

  it('skips dependencies, VCS data, build output and paths outside the workdir', () => {
    expect(toShareablePath('/home/project/node_modules/react/index.js')).toBeNull();
    expect(toShareablePath('/home/project/app/node_modules/x.js')).toBeNull();
    expect(toShareablePath('/home/project/.git/config')).toBeNull();
    expect(toShareablePath('/home/project/dist/index.js')).toBeNull();
    expect(toShareablePath('/home/project/build/main.js')).toBeNull();
    expect(toShareablePath('/home/project/.next/cache.json')).toBeNull();
    expect(toShareablePath('/tmp/secret.txt')).toBeNull();
    expect(toShareablePath('/home/project/../etc/passwd')).toBeNull();
    expect(toShareablePath('/home/project')).toBeNull();
  });

  it('keeps files that only look like ignored folders', () => {
    expect(toShareablePath('/home/project/dist.config.js')).toBe('dist.config.js');
    expect(toShareablePath('/home/project/src/build.ts')).toBe('src/build.ts');
  });
});

describe('collectShareFiles', () => {
  const fileMap: FileMap = {
    '/home/project': { type: 'folder' },
    '/home/project/src': { type: 'folder' },
    '/home/project/index.html': file('<h1>Hallo</h1>'),
    '/home/project/src/main.js': file('console.log("ä");'),
    '/home/project/node_modules/lib/index.js': file('module.exports = 1;'),
    '/home/project/dist/bundle.js': file('bundle'),
    '/home/project/logo.png': file('iVBORw0K', true),
    '/home/project/photo.jpg': file('', true),
    '/home/project/deleted.txt': undefined,
  };

  it('keeps files only, with relative paths, and skips ignored folders', async () => {
    const result = await collectShareFiles(fileMap);

    expect(Object.keys(result.files).sort()).toEqual(['index.html', 'logo.png', 'photo.jpg', 'src/main.js']);
    expect(result.files['index.html']).toEqual({ content: '<h1>Hallo</h1>', isBinary: false });
    expect(result.fileCount).toBe(4);
  });

  it('keeps existing base64 for binaries and reads missing binary content from the container', async () => {
    const readBinary = vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0x00]));
    const result = await collectShareFiles(fileMap, { readBinary });

    expect(result.files['logo.png']).toEqual({ content: 'iVBORw0K', isBinary: true });
    expect(result.files['photo.jpg']).toEqual({ content: '/9j/AA==', isBinary: true });
    expect(readBinary).toHaveBeenCalledTimes(1);
    expect(readBinary).toHaveBeenCalledWith('photo.jpg');
  });

  it('keeps an empty binary when reading it fails', async () => {
    const result = await collectShareFiles(fileMap, {
      readBinary: async () => {
        throw new Error('ENOENT');
      },
    });

    expect(result.files['photo.jpg']).toEqual({ content: '', isBinary: true });
  });

  it('counts UTF-8 bytes of paths and contents like the server', async () => {
    const result = await collectShareFiles({
      '/home/project/a.txt': file('ä'),
      '/home/project/ü.txt': file('abc'),
    });

    // 'a.txt' (5) + 'ä' (2) + 'ü.txt' (6) + 'abc' (3)
    expect(result.sizeBytes).toBe(16);
  });
});

describe('helpers', () => {
  it('measures UTF-8 length and encodes base64', () => {
    expect(utf8ByteLength('€')).toBe(3);
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe('aGk=');

    const large = new Uint8Array(100_000).map((_, index) => index % 256);
    expect(Buffer.from(bytesToBase64(large), 'base64').equals(Buffer.from(large))).toBe(true);
  });

  it('detects whether the workbench has shareable files', () => {
    expect(hasShareableFiles({})).toBe(false);
    expect(hasShareableFiles({ '/home/project/src': { type: 'folder' } })).toBe(false);
    expect(hasShareableFiles({ '/home/project/node_modules/x.js': file('x') })).toBe(false);
    expect(hasShareableFiles({ '/home/project/index.html': file('x') })).toBe(true);
  });
});
