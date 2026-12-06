import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertPublicEgress, isPrivateAddress, type LookupAll } from './egress';

const resolvesTo =
  (...addresses: string[]): LookupAll =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

describe('assertPublicEgress', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('rejects names that resolve to private, loopback, link-local or Docker addresses', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');

    for (const address of ['172.17.0.1', '10.0.0.5', '127.0.0.1', '169.254.169.254', '::1', 'fd00::1', 'fe80::1']) {
      await expect(assertPublicEgress(new URL('http://evil.example/'), resolvesTo(address))).rejects.toThrow(
        /not allowed/,
      );
    }

    await expect(
      assertPublicEgress(new URL('http://mixed.example/'), resolvesTo('93.184.216.34', '10.1.2.3')),
    ).rejects.toThrow(/not allowed/);
  });

  it('rejects single-label and internal host names without a lookup', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');

    const lookup = vi.fn(resolvesTo('93.184.216.34'));

    for (const url of [
      'http://caddy/',
      'http://app-prod:5173/',
      'http://host.docker.internal:11434/',
      'http://nas.lan/',
    ]) {
      await expect(assertPublicEgress(new URL(url), lookup)).rejects.toThrow(/not allowed/);
    }

    expect(lookup).not.toHaveBeenCalled();
  });

  it('allows public addresses and fails closed when the name does not resolve', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'on');

    await expect(
      assertPublicEgress(new URL('https://example.com/'), resolvesTo('93.184.216.34', '2606:2800:220:1::1')),
    ).resolves.toBeUndefined();
    await expect(
      assertPublicEgress(new URL('https://nope.example/'), async () => Promise.reject(new Error('ENOTFOUND'))),
    ).rejects.toThrow(/could not be resolved/);
  });

  it('does nothing when classroom mode is off (upstream behaviour)', async () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    const lookup = vi.fn(resolvesTo('10.0.0.1'));
    await expect(assertPublicEgress(new URL('http://caddy/'), lookup)).resolves.toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('classifies mapped IPv4 and documentation ranges', () => {
    expect(isPrivateAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateAddress('::ffff:93.184.216.34')).toBe(false);
    expect(isPrivateAddress('2001:db8::1')).toBe(true);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
  });
});
