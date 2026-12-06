import { isClassroomMode } from './config';

/*
 * Public-only egress for server-side fetches with participant-chosen URLs
 * (/api/web-search, GitLab API routes) on a classroom server (NFR-01). The
 * upstream check only sees the hostname text. Here every resolved address must
 * be public, so a participant cannot read Docker services, the host or a
 * metadata endpoint through a DNS name. egressFetch checks the addresses at
 * connect time, so DNS rebinding between check and connect does not help.
 */

export type LookupAll = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_SUFFIXES = ['.internal', '.local', '.localhost', '.lan', '.home.arpa'];

async function defaultLookup(hostname: string) {
  const { lookup } = await import('node:dns/promises');

  return lookup(hostname, { all: true, verbatim: true });
}

function isPrivateIPv4(address: string): boolean {
  const parts = address.split('.').map(Number);

  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }

  const [a, b] = parts;

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Only global unicast IPv6 (2000::/3) is public; mapped IPv4 is checked as IPv4. */
export function isPrivateAddress(address: string): boolean {
  const value = address.toLowerCase();

  if (!value.includes(':')) {
    return isPrivateIPv4(value);
  }

  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);

  if (mapped) {
    return isPrivateIPv4(mapped[1]);
  }

  return (
    !/^[23][0-9a-f]{3}:/.test(value) ||
    value.startsWith('2001:db8:') ||
    value.startsWith('2002:') ||
    /^3fff:(?:[0-9a-f]{1,3}|0[0-9a-f]{3}):/.test(value)
  );
}

/** Throws when classroom mode is on and `url` may reach a non-public address. */
export async function assertPublicEgress(url: URL, lookup: LookupAll = defaultLookup): Promise<void> {
  if (!isClassroomMode()) {
    return;
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, '');

  if (!host.includes('.') || BLOCKED_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) {
    throw new Error('Private, local, and reserved network addresses are not allowed');
  }

  let addresses: Array<{ address: string }>;

  try {
    addresses = await lookup(host);
  } catch {
    throw new Error('The host name could not be resolved');
  }

  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('Private, local, and reserved network addresses are not allowed');
  }
}

const BLOCKED_MESSAGE = 'Private, local, and reserved network addresses are not allowed';

export interface EgressInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;

  /** Upstream redirect handling when classroom mode is off. In classroom mode redirects are never followed. */
  redirect?: RequestRedirect;
}

/**
 * fetch() for participant-chosen URLs. Classroom mode: node:http(s) with a
 * lookup that rejects non-public addresses for the actual connection, and no
 * automatic redirects. Otherwise: plain fetch (upstream behaviour).
 */
export async function egressFetch(url: URL, init: EgressInit = {}): Promise<Response> {
  if (!isClassroomMode()) {
    return fetch(url, init);
  }

  await assertPublicEgress(url);

  const [{ request }, dns, stream] = await Promise.all([
    url.protocol === 'https:' ? import('node:https') : import('node:http'),
    import('node:dns'),
    import('node:stream'),
  ]);

  const guardedLookup = (
    hostname: string,
    options: { all?: boolean },
    callback: (error: Error | null, address?: unknown, family?: number) => void,
  ) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        callback(error);
        return;
      }

      if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
        callback(new Error(BLOCKED_MESSAGE));
        return;
      }

      if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    });
  };

  return new Promise<Response>((resolve, reject) => {
    const req = request(
      url,
      { method: init.method ?? 'GET', headers: init.headers, signal: init.signal, lookup: guardedLookup as never },
      (res) => {
        const headers = new Headers();

        for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
          headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
        }

        const status = res.statusCode ?? 502;
        const noBody = init.method === 'HEAD' || [101, 204, 205, 304].includes(status);

        if (noBody) {
          res.resume();
        }

        resolve(
          new Response(noBody ? null : (stream.Readable.toWeb(res) as ReadableStream<Uint8Array>), {
            status,
            statusText: res.statusMessage,
            headers,
          }),
        );
      },
    );

    req.on('error', reject);

    if (init.body !== undefined) {
      req.write(init.body);
    }

    req.end();
  });
}
