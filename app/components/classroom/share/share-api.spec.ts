import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSharedProject, postShare } from './share-api';
import { buildShareZip, zipFileName } from './zip';

const files = { 'index.html': { content: '<p>x</p>', isBinary: false } };

function mockFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) {
      throw response;
    }

    return response;
  });
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

describe('postShare', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts title and files and returns the link', async () => {
    const fetchMock = mockFetch(Response.json({ id: 'abc', url: 'https://x/s/abc', taskId: null }, { status: 201 }));

    await expect(postShare({ title: 'App', files })).resolves.toEqual({
      ok: true,
      id: 'abc',
      url: 'https://x/s/abc',
      taskId: null,
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/classroom/share');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ title: 'App', files, taskId: null });
  });

  it('sends the chosen task and returns the stored one (FR-17)', async () => {
    const fetchMock = mockFetch(Response.json({ id: 'abc', url: 'https://x/s/abc', taskId: 't-2' }, { status: 201 }));

    await expect(postShare({ title: 'App', files, taskId: 't-2' })).resolves.toMatchObject({ taskId: 't-2' });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ title: 'App', files, taskId: 't-2' });
  });

  it('keeps the route message for too-large projects', async () => {
    mockFetch(
      Response.json(
        { error: true, code: 'too_large', message: 'Das Projekt ist zu groß zum Teilen (max. 10 MB).' },
        { status: 413 },
      ),
    );

    await expect(postShare({ title: '', files })).resolves.toMatchObject({
      ok: false,
      code: 'too_large',
      message: 'Das Projekt ist zu groß zum Teilen (max. 10 MB).',
    });
  });

  it('replaces the generic body-limit message with a share-specific one', async () => {
    mockFetch(Response.json({ error: true, code: 'too_large', message: 'Die Anfrage ist zu groß.' }, { status: 413 }));

    const result = await postShare({ title: '', files });
    expect(result).toMatchObject({ ok: false, code: 'too_large' });
    expect(!result.ok && result.message).toContain('Entferne große Dateien');
  });

  it('maps a closed room to the share message', async () => {
    mockFetch(
      Response.json({ error: true, code: 'room_closed', message: 'Der Raum ist geschlossen.' }, { status: 403 }),
    );

    await expect(postShare({ title: '', files })).resolves.toMatchObject({
      ok: false,
      code: 'room_closed',
      message: 'Teilen geht nur, solange der Raum offen ist.',
    });
  });

  it('reports network errors in German', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(postShare({ title: '', files })).resolves.toMatchObject({ ok: false, code: 'network' });
  });
});

describe('fetchSharedProject', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns not found for 404', async () => {
    mockFetch(Response.json({ error: true, code: 'not_found' }, { status: 404 }));

    await expect(fetchSharedProject('missing')).resolves.toMatchObject({
      ok: false,
      status: 404,
      message: 'Geteiltes Projekt nicht gefunden.',
    });
  });

  it('returns the project', async () => {
    const project = { id: 'a', title: 'T', createdAt: 1, authorName: 'Anna', roomSlug: 'r', files };
    mockFetch(Response.json(project));

    await expect(fetchSharedProject('a')).resolves.toEqual({ ok: true, project });
  });
});

describe('zip', () => {
  it('makes a safe file name', () => {
    expect(zipFileName('Meine Wetter-App: Größe!')).toBe('meine_wetter_app_grosse.zip');
    expect(zipFileName('???')).toBe('projekt.zip');
  });

  it('includes text and binary files', async () => {
    const zipModule = await import('jszip');

    const blob = await buildShareZip({
      'src/a.txt': { content: 'hallo', isBinary: false },
      'img.bin': { content: 'AAEC', isBinary: true },
    });

    const zip = await zipModule.default.loadAsync(await blob.arrayBuffer());

    expect(await zip.file('src/a.txt')!.async('string')).toBe('hallo');
    expect(Array.from(await zip.file('img.bin')!.async('uint8array'))).toEqual([0, 1, 2]);
  });
});
