import type { SharedFiles } from '~/lib/classroom/types';

/** File name for a ZIP download: lower case, safe characters only. */
export function zipFileName(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

  return `${base || 'projekt'}.zip`;
}

/** Build a ZIP of a shared project, binary files included. */
export async function buildShareZip(files: SharedFiles): Promise<Blob> {
  const zipModule = await import('jszip');
  const zip = new zipModule.default();

  for (const [path, file] of Object.entries(files)) {
    if (path.split('/').includes('..')) {
      continue;
    }

    zip.file(path, file.content, file.isBinary ? { base64: true } : undefined);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function downloadShareZip(title: string, files: SharedFiles): Promise<void> {
  const [blob, { default: fileSaver }] = await Promise.all([buildShareZip(files), import('file-saver')]);
  fileSaver.saveAs(blob, zipFileName(title));
}
