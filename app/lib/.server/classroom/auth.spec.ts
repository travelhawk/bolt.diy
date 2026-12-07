import { describe, expect, it, vi } from 'vitest';
import {
  ADMIN_COOKIE,
  checkAdminPassword,
  createAdminCookie,
  createParticipantCookie,
  decryptText,
  encryptText,
  getAdminSession,
  getParticipantSession,
  hashSecret,
  isSecureRequest,
  PARTICIPANT_COOKIE,
  requireAdmin,
  requireParticipant,
  signPayload,
  verifyPayload,
  verifySecret,
} from './auth';
import { getDb } from './db';
import { ClassroomError } from './errors';
import { createRoom, joinAsLeader } from './rooms';
import { roomInput, TEST_ADMIN_PASSWORD, useClassroomTestEnv } from './test-helpers';

function cookieValue(setCookie: string) {
  return setCookie.split(';')[0];
}

describe('classroom auth', () => {
  useClassroomTestEnv();

  it('hashes secrets with scrypt and verifies only the right one', () => {
    const stored = hashSecret('kiwi-47-mond');

    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(stored).not.toContain('kiwi');
    expect(verifySecret('kiwi-47-mond', stored)).toBe(true);
    expect(verifySecret('kiwi-47-mund', stored)).toBe(false);
    expect(verifySecret('kiwi-47-mond', 'garbage')).toBe(false);
  });

  it('encrypts room passwords reversibly, bound to the session secret', () => {
    const encrypted = encryptText('kiwi-47-mond');

    expect(encrypted).not.toContain('kiwi');
    expect(decryptText(encrypted)).toBe('kiwi-47-mond');

    vi.stubEnv('SESSION_SECRET', 'another-secret');
    expect(decryptText(encrypted)).toBeUndefined();
  });

  it('rejects tampered and expired signed payloads', () => {
    const value = signPayload({ v: 1, exp: Date.now() + 1000 });

    expect(verifyPayload(value)).toMatchObject({ v: 1 });

    const [data, signature] = value.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, a: 1, exp: Date.now() + 1000 })).toString('base64url');
    expect(verifyPayload(`${forged}.${signature}`)).toBeUndefined();
    expect(verifyPayload(`${data}.x${signature.slice(1)}`)).toBeUndefined();
    expect(verifyPayload(signPayload({ v: 1, exp: Date.now() - 1 }))).toBeUndefined();
    expect(verifyPayload('nonsense')).toBeUndefined();
  });

  it('checks the admin password and issues an admin session', () => {
    expect(checkAdminPassword(TEST_ADMIN_PASSWORD)).toBe(true);
    expect(checkAdminPassword('wrong')).toBe(false);

    const setCookie = createAdminCookie(new Request('http://localhost/api/classroom/admin/login'));
    expect(setCookie).toMatch(new RegExp(`^${ADMIN_COOKIE}=`));
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const request = new Request('http://localhost/api/classroom/admin/rooms', {
      headers: { cookie: cookieValue(setCookie) },
    });
    expect(getAdminSession(request)).not.toBeNull();
  });

  it('disables admin sessions when ADMIN_PASSWORD is missing', () => {
    const setCookie = createAdminCookie(new Request('http://localhost/'));
    vi.stubEnv('ADMIN_PASSWORD', '');

    const request = new Request('http://localhost/api/x', { headers: { cookie: cookieValue(setCookie) } });
    expect(getAdminSession(request)).toBeNull();
    expect(checkAdminPassword('')).toBe(false);
  });

  it('answers 401 JSON for APIs and redirects pages without admin session', () => {
    expect(() => requireAdmin(new Request('http://localhost/api/classroom/admin/rooms'))).toThrow(ClassroomError);

    let thrown: unknown;

    try {
      requireAdmin(new Request('http://localhost/admin'));
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).headers.get('Location')).toBe('/admin/login');
  });

  it('sets Secure on https and behind a TLS proxy only', () => {
    expect(createAdminCookie(new Request('https://example.org/'))).toContain('Secure');
    expect(createAdminCookie(new Request('http://localhost/'))).not.toContain('Secure');

    const proxied = new Request('http://app:5173/', { headers: { 'x-forwarded-proto': 'https' } });
    expect(isSecureRequest(proxied)).toBe(true);
    expect(createAdminCookie(proxied)).toContain('Secure');

    vi.stubEnv('TRUST_PROXY', '0');
    expect(isSecureRequest(proxied)).toBe(false);
  });

  it('re-checks participant sessions against the database', () => {
    const { room } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);

    const setCookie = createParticipantCookie(new Request('http://localhost/'), {
      participantId: participant.id,
      roomId: room.id,
    });
    expect(setCookie).toMatch(new RegExp(`^${PARTICIPANT_COOKIE}=`));

    const request = () =>
      new Request('http://localhost/api/classroom/me', { headers: { cookie: cookieValue(setCookie) } });
    expect(getParticipantSession(request())?.participant.id).toBe(participant.id);

    getDb().prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
    expect(getParticipantSession(request())).toBeNull();
    expect(() => requireParticipant(request())).toThrow(ClassroomError);
  });

  it('ignores a participant cookie signed with another secret', () => {
    const { room } = createRoom(roomInput());
    const { participant } = joinAsLeader(room.id);

    const setCookie = createParticipantCookie(new Request('http://localhost/'), {
      participantId: participant.id,
      roomId: room.id,
    });

    vi.stubEnv('SESSION_SECRET', 'rotated-secret');

    const request = new Request('http://localhost/', { headers: { cookie: cookieValue(setCookie) } });
    expect(getParticipantSession(request)).toBeNull();
  });
});
