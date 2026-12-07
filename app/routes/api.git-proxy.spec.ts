import { RouterContextProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedGitUrl, loader } from './api.git-proxy.$';

const TOKEN = 'Basic dXNlcjpnaHBfU0VDUkVUX1RPS0VO';

const fetchMock = vi.fn<typeof fetch>();
const logs: unknown[][] = [];

function context() {
  return Object.assign(new RouterContextProvider(), { cloudflare: {}, clientAddress: '127.0.0.1' });
}

async function proxy(path: string, headers: Record<string, string> = { authorization: TOKEN }) {
  const request = new Request(`http://localhost/api/git-proxy/${path}`, { headers });
  const splat = path.split('?')[0];

  return (await loader({ request, params: { '*': splat }, context: context() } as never)) as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  logs.length = 0;

  for (const method of ['log', 'info', 'debug', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logs.push(args);
    });
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function loggedText() {
  return JSON.stringify(logs);
}

describe('isAllowedGitUrl', () => {
  it('allows only plain https URLs on known git hosts', () => {
    expect(isAllowedGitUrl('https://github.com/a/b.git/info/refs')).toBe(true);
    expect(isAllowedGitUrl('https://GitLab.com/a/b.git')).toBe(true);
    expect(isAllowedGitUrl('https://github.com@evil.example/x')).toBe(false);
    expect(isAllowedGitUrl('https://github.com.evil.example/x')).toBe(false);
    expect(isAllowedGitUrl('https://github.com:8443/x')).toBe(false);
    expect(isAllowedGitUrl('http://github.com/x')).toBe(false);
    expect(isAllowedGitUrl('https://169.254.169.254/latest')).toBe(false);
  });
});

describe('git proxy in classroom mode', () => {
  beforeEach(() => vi.stubEnv('CLASSROOM_MODE', 'on'));

  it('refuses other hosts without fetching', async () => {
    for (const path of ['evil.example/x', 'github.com@evil.example/x', '169.254.169.254/latest/meta-data']) {
      const response = await proxy(path);

      expect(response.status, path).toBe(403);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('proxies GitHub with the user token but never logs it', async () => {
    fetchMock.mockResolvedValue(new Response('refs', { status: 200 }));

    const response = await proxy('github.com/acme/app.git/info/refs?service=git-upload-pack');

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('refs');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://github.com/acme/app.git/info/refs?service=git-upload-pack');
    expect(new Headers(init?.headers).get('authorization')).toBe(TOKEN);
    expect(loggedText()).not.toContain('dXNlcjpnaHBf');
  });

  it('does not follow redirects to other hosts', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }),
    );

    const response = await proxy('github.com/acme/app.git/info/refs');

    expect(response.status).toBe(403);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('follows redirects between git hosts and drops the token on a host change', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(null, { status: 301, headers: { location: 'https://codeload.github.com/acme/app' } }),
      )
      .mockResolvedValueOnce(new Response('zip', { status: 200 }));

    const response = await proxy('github.com/acme/app');

    expect(response.status).toBe(200);
    expect(response.headers.get('x-redirected-url')).toBe('https://codeload.github.com/acme/app');
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('authorization')).toBeNull();
  });
});

describe('git proxy outside classroom mode', () => {
  beforeEach(() => vi.stubEnv('CLASSROOM_MODE', 'off'));

  it('keeps proxying any host but does not log headers', async () => {
    fetchMock.mockResolvedValue(new Response('ok', { status: 200 }));

    const response = await proxy('git.example.org/repo.git/info/refs', {
      authorization: TOKEN,
      'x-authorization': 'Bearer x-secret-value',
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loggedText()).not.toContain('dXNlcjpnaHBf');
    expect(loggedText()).not.toContain('x-secret-value');
  });
});
