import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout, getCachedImageSupport, listBackendModels, readImageSupport } from './models';
import { useClassroomTestEnv } from './test-helpers';

/** A fetch that never answers and only ends when its signal aborts. */
const hangingFetch: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });

describe('fetchWithTimeout', () => {
  it('aborts a hanging backend after the limit', async () => {
    const started = Date.now();

    await expect(fetchWithTimeout(50, hangingFetch)('https://gateway.test/config')).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('keeps the caller signal working', async () => {
    const controller = new AbortController();

    const pending = fetchWithTimeout(60_000, hangingFetch)('https://gateway.test/config', {
      signal: controller.signal,
    });

    controller.abort(new Error('caller aborted'));

    await expect(pending).rejects.toThrow('caller aborted');
  });

  it('passes the response through when the backend answers in time', async () => {
    const ok: typeof fetch = async () => new Response('{"models":[]}', { status: 200 });
    const response = await fetchWithTimeout(1000, ok)('https://gateway.test/config');

    expect(response.status).toBe(200);
  });
});

describe('image support from model metadata (FR-17)', () => {
  it('reads OpenRouter modalities, gateway tags and says nothing when unknown', () => {
    expect(readImageSupport({ architecture: { input_modalities: ['text', 'image'] } })).toBe(true);
    expect(readImageSupport({ architecture: { input_modalities: ['text'] } })).toBe(false);
    expect(readImageSupport({ tags: ['reasoning', 'vision'] })).toBe(true);
    expect(readImageSupport({ tags: ['tool-use'] })).toBe(false);
    expect(readImageSupport({ modalities: { input: ['image'] } })).toBe(true);
    expect(readImageSupport({ id: 'x' })).toBeUndefined();
    expect(readImageSupport(null)).toBeUndefined();
  });
});

describe('backend model list with image support', () => {
  useClassroomTestEnv();

  afterEach(() => vi.unstubAllGlobals());

  it('takes image support from the OpenRouter model list', async () => {
    vi.stubEnv('AI_PROVIDER', 'openrouter');
    vi.stubEnv('OPENROUTER_BASE_URL', 'http://models.test/api/v1');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          data: [
            { id: 'a/vision', name: 'V', architecture: { input_modalities: ['text', 'image'] } },
            { id: 'b/text', name: 'T', architecture: { input_modalities: ['text'] } },
            { id: 'c/unknown', name: 'U' },
          ],
        }),
      ),
    );

    const models = await listBackendModels({ force: true });

    expect(models.map((model) => [model.id, model.supportsImages])).toEqual([
      ['a/vision', true],
      ['b/text', false],
      ['c/unknown', undefined],
    ]);
    expect(getCachedImageSupport('a/vision')).toBe(true);
    expect(getCachedImageSupport('b/text')).toBe(false);
    expect(getCachedImageSupport('nope')).toBeUndefined();
  });

  it('merges gateway tags from /v1/models and treats a failing capability list as unknown', async () => {
    vi.stubEnv('AI_PROVIDER', 'gateway');
    vi.stubEnv('AI_GATEWAY_API_KEY', 'vck_test');
    vi.stubEnv('AI_GATEWAY_BASE_URL', 'http://gateway.test/v3/ai');

    const spec = (modelId: string) => ({ specificationVersion: 'v4', provider: 'x', modelId });

    const config = {
      models: [
        { id: 'a/vision', name: 'V', pricing: { input: '0.000001', output: '0.000002' }, specification: spec('a') },
        { id: 'b/text', name: 'T', pricing: { input: '0.000001', output: '0.000002' }, specification: spec('b') },
      ],
    };

    let capabilities: Response | (() => Response) = Response.json({
      data: [
        { id: 'a/vision', tags: ['vision', 'tool-use'] },
        { id: 'b/text', tags: ['tool-use'] },
      ],
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);

      if (url === 'http://gateway.test/v1/models') {
        return typeof capabilities === 'function' ? capabilities() : capabilities;
      }

      return Response.json(config);
    });
    vi.stubGlobal('fetch', fetchMock);

    const models = await listBackendModels({ force: true });
    expect(models.map((model) => [model.id, model.supportsImages, model.inputPerMTok])).toEqual([
      ['a/vision', true, 1],
      ['b/text', false, 1],
    ]);

    capabilities = () => new Response('down', { status: 500 });

    const fallback = await listBackendModels({ force: true });
    expect(fallback.map((model) => model.supportsImages)).toEqual([undefined, undefined]);
  });
});
