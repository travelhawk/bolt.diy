import { describe, expect, it } from 'vitest';
import { fetchWithTimeout } from './models';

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
