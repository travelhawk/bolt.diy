import type { SharedFiles } from '~/lib/classroom/types';
import type { FileMap } from '~/lib/stores/files';
import { WORK_DIR } from '~/utils/constants';

/*
 * Collect the current workbench files for sharing (FR-11): files only,
 * relative paths, no dependencies or build output. Binary files travel as
 * base64 with `isBinary`.
 */

/** Folder names that are never shared: dependencies, VCS data and build output. */
export const SHARE_IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.astro',
  '.vite',
  '.cache',
  '.turbo',
  'coverage',
]);

export interface CollectShareFilesOptions {
  workdir?: string;

  /**
   * Reads the bytes of a binary file whose content is missing from the store
   * (files written by npm or the AI reach the store without content). Gets the
   * path relative to the workdir.
   */
  readBinary?: (relativePath: string) => Promise<Uint8Array | null | undefined>;
}

export interface CollectedShareFiles {
  files: SharedFiles;

  /** Same measure as the server: UTF-8 bytes of paths plus contents. */
  sizeBytes: number;
  fileCount: number;
}

const encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';

  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

/** Relative path inside the workdir, or null when the path is outside it or ignored. */
export function toShareablePath(absolutePath: string, workdir: string = WORK_DIR): string | null {
  const prefix = workdir.endsWith('/') ? workdir : `${workdir}/`;

  if (!absolutePath.startsWith(prefix)) {
    return null;
  }

  const segments = absolutePath
    .slice(prefix.length)
    .split('/')
    .filter((segment) => segment && segment !== '.');

  if (segments.length === 0 || segments.includes('..')) {
    return null;
  }

  if (segments.slice(0, -1).some((segment) => SHARE_IGNORED_DIRS.has(segment))) {
    return null;
  }

  return segments.join('/');
}

export async function collectShareFiles(
  fileMap: FileMap,
  { workdir = WORK_DIR, readBinary }: CollectShareFilesOptions = {},
): Promise<CollectedShareFiles> {
  const files: SharedFiles = {};

  let sizeBytes = 0;

  const paths = Object.keys(fileMap).sort();

  for (const absolutePath of paths) {
    const dirent = fileMap[absolutePath];

    if (dirent?.type !== 'file') {
      continue;
    }

    const path = toShareablePath(absolutePath, workdir);

    if (!path) {
      continue;
    }

    let content = dirent.content ?? '';

    if (dirent.isBinary && !content && readBinary) {
      try {
        const bytes = await readBinary(path);
        content = bytes ? bytesToBase64(bytes) : '';
      } catch {
        content = '';
      }
    }

    files[path] = { content, isBinary: dirent.isBinary === true };
    sizeBytes += utf8ByteLength(path) + utf8ByteLength(content);
  }

  return { files, sizeBytes, fileCount: Object.keys(files).length };
}

/** True when the workbench holds at least one file that would be shared. */
export function hasShareableFiles(fileMap: FileMap, workdir: string = WORK_DIR): boolean {
  return Object.entries(fileMap).some(
    ([path, dirent]) => dirent?.type === 'file' && toShareablePath(path, workdir) !== null,
  );
}
