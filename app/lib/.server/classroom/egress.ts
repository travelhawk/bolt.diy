import { isClassroomMode } from './config';

/*
 * Public-only egress for server-side page fetches (/api/web-search) on a
 * classroom server (NFR-01). The upstream check only sees the hostname text.
 * Here the name is resolved and every address must be public, so a participant
 * cannot read Docker services, the host or a metadata endpoint through a DNS
 * name. A short DNS rebinding window remains; BETRIEB.md also advises an
 * outbound firewall.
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

  return !/^[23][0-9a-f]{0,3}:/.test(value) || value.startsWith('2001:db8:') || value.startsWith('2002:');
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
