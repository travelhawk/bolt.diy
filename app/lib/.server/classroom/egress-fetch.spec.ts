import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { egressFetch } from './egress';
import { webFetch } from '~/lib/services/webTools.server';

/*
 * DNS rebinding: the pre-check (node:dns/promises) sees a public address, the
 * connection lookup (node:dns) gets a private one. egressFetch must refuse the
 * connection, because it checks the address it actually connects to.
 */
const answers = vi.hoisted(() => ({ check: '93.184.216.34', connect: '127.0.0.1' }));

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: answers.check, family: 4 }]),
}));

vi.mock('node:dns', () => ({
  lookup: vi.fn((_host: string, _options: unknown, callback: (e: Error | null, a: unknown) => void) =>
    callback(null, [{ address: answers.connect, family: 4 }]),
  ),
}));

let server: Server;
let port = 0;
let hits = 0;

beforeAll(async () => {
  server = createServer((_req, res) => {
    hits++;
    res.end('internal secret');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  hits = 0;
});

describe('egressFetch in classroom mode', () => {
  it('refuses a connection when the name rebinds to a private address after the check', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');

    await expect(egressFetch(new URL(`http://rebind.example:${port}/`))).rejects.toThrow(/not allowed/);
    expect(hits).toBe(0);
  });

  it('runs the egress check inside webFetch', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');
    answers.check = '10.0.0.8';

    await expect(webFetch('http://looks-public.example/')).rejects.toThrow(/not allowed/);
    expect(hits).toBe(0);
    answers.check = '93.184.216.34';
  });
});

describe('egressFetch with classroom mode off', () => {
  it('uses plain fetch with the given redirect mode (upstream behaviour)', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    const fetchMock = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);

    const response = await egressFetch(new URL('http://caddy/'), { redirect: 'manual' });

    expect(await response.text()).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(new URL('http://caddy/'), { redirect: 'manual' });
  });
});
