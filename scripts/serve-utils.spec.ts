import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  assetHeaders,
  bodyLimit,
  bodyLimitFor,
  CHAT_BODY_LIMIT,
  DEFAULT_BODY_LIMIT,
  envFlag,
  limitBody,
  resolveAssetPath,
  resolveForwarded,
  toNodeHeaders,
} from './serve-utils.mjs';

describe('serve.mjs helpers', () => {
  it('honours X-Forwarded-* only behind a trusted proxy', () => {
    const headers = {
      host: 'app:5173',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'coderaum.example.org',
      'x-forwarded-for': '6.6.6.6, 203.0.113.7',
    };

    expect(resolveForwarded(headers, '172.18.0.2', true)).toEqual({
      proto: 'https',
      host: 'coderaum.example.org',
      clientAddress: '203.0.113.7',
    });
    expect(resolveForwarded(headers, '::ffff:172.18.0.2', false)).toEqual({
      proto: 'http',
      host: 'app:5173',
      clientAddress: '172.18.0.2',
    });
  });

  it('falls back to localhost for an invalid host header', () => {
    expect(resolveForwarded({ host: 'evil.com/<script>' }, '1.1.1.1', false).host).toBe('localhost');
    expect(resolveForwarded({ host: '[::1]:5173' }, '1.1.1.1', false).host).toBe('[::1]:5173');
  });

  it('refuses path traversal and bad encodings for static files', () => {
    const dir = join('/srv', 'build', 'client');

    expect(resolveAssetPath(dir, '/assets/app.js')).toBe(join(dir, 'assets', 'app.js'));
    expect(resolveAssetPath(dir, '/%2e%2e%2fclient2/secret')).toBeUndefined();
    expect(resolveAssetPath(dir, '/x/%2e%2e%2f%2e%2e%2f%2e%2e%2fetc/passwd')).toBeUndefined();
    expect(resolveAssetPath(dir, '/%E0%A4%A')).toBeUndefined();
    expect(resolveAssetPath(dir, '/')).toBeUndefined();
  });

  it('sets isolation headers on assets and long caching on hashed files', () => {
    expect(assetHeaders('text/javascript', '/assets/a.js')).toMatchObject({
      'cross-origin-embedder-policy': 'credentialless',
      'cross-origin-resource-policy': 'same-origin',
      'cache-control': 'public, max-age=31536000, immutable',
    });
    expect(assetHeaders('image/svg+xml', '/favicon.svg')['cache-control']).toBeUndefined();
  });

  it('keeps every Set-Cookie header', () => {
    const headers = new Headers();
    headers.append('set-cookie', 'a=1; Path=/');
    headers.append('set-cookie', 'b=2; Path=/');
    headers.set('content-type', 'application/json');

    expect(toNodeHeaders(headers)).toEqual({
      'content-type': 'application/json',
      'set-cookie': ['a=1; Path=/', 'b=2; Path=/'],
    });
  });

  it('limits the request body', async () => {
    const chunks: Buffer[] = [];

    for await (const chunk of limitBody(Readable.from([Buffer.alloc(4), Buffer.alloc(4)]), 8)) {
      chunks.push(chunk);
    }

    expect(Buffer.concat(chunks)).toHaveLength(8);

    await expect(
      Array.fromAsync(limitBody(Readable.from([Buffer.alloc(5), Buffer.alloc(5)]), 8)),
    ).rejects.toMatchObject({
      status: 413,
    });
  });

  it('parses flags and the body limit', () => {
    expect(envFlag(undefined)).toBe(true);
    expect(envFlag('0')).toBe(false);
    expect(envFlag('off')).toBe(false);
    expect(envFlag('1')).toBe(true);
    expect(bodyLimit({})).toBe(DEFAULT_BODY_LIMIT);
    expect(bodyLimit({ SHARE_MAX_BYTES: String(20 * 1024 * 1024) })).toBe(40 * 1024 * 1024 + 64 * 1024);
  });

  it('raises the body limit for /api/chat only (3 task images of 3 MB as data URLs)', () => {
    const threeImages = 3 * Math.ceil((3 * 1024 * 1024) / 3) * 4 + 3 * 64;

    expect(CHAT_BODY_LIMIT).toBeGreaterThan(threeImages + 1024 * 1024);
    expect(bodyLimitFor('/api/chat', DEFAULT_BODY_LIMIT)).toBe(CHAT_BODY_LIMIT);
    expect(bodyLimitFor('/api/chat?x=1', DEFAULT_BODY_LIMIT)).toBe(CHAT_BODY_LIMIT);
    expect(bodyLimitFor('/api/chat', 40 * 1024 * 1024)).toBe(40 * 1024 * 1024);

    for (const path of ['/api/enhancer', '/api/llmcall', '/api/classroom/share', '/api/chatty', '/api/chat/x']) {
      expect(bodyLimitFor(path, DEFAULT_BODY_LIMIT), path).toBe(DEFAULT_BODY_LIMIT);
    }
  });
});
