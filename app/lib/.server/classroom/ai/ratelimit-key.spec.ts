import { describe, expect, it, vi } from 'vitest';
import { getClassroomRateLimitSubject } from './ratelimit-key';
import { participantCookie, setupRoom } from './test-helpers';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';
import { checkRateLimit } from '~/lib/security';

const NAT_IP = { clientAddress: '203.0.113.7' };

function request(cookie?: string) {
  return new Request('http://localhost/api/chat', { method: 'POST', headers: cookie ? { cookie } : {} });
}

describe('classroom rate-limit subject (NFR-04)', () => {
  useClassroomTestEnv();

  it('keys by participant for a valid session and by IP otherwise', () => {
    const { room, anna } = setupRoom();

    expect(getClassroomRateLimitSubject(request(participantCookie(anna.id, room.id)))).toBe(`participant:${anna.id}`);
    expect(getClassroomRateLimitSubject(request('cr_part=forged.signature'))).toBeUndefined();
    expect(getClassroomRateLimitSubject(request())).toBeUndefined();

    vi.stubEnv('CLASSROOM_MODE', 'off');
    expect(getClassroomRateLimitSubject(request(participantCookie(anna.id, room.id)))).toBeUndefined();
  });

  it('gives every participant behind one NAT IP an own chat limit', () => {
    const { room, anna, ben } = setupRoom();
    const endpoint = `/api/chat-nat-${room.id}`;
    const annaRequest = request(participantCookie(anna.id, room.id));

    let annaAllowed = 0;

    for (let i = 0; i < 150; i++) {
      annaAllowed += checkRateLimit(annaRequest, endpoint, NAT_IP).allowed ? 1 : 0;
    }

    expect(annaAllowed).toBe(100);
    expect(checkRateLimit(request(participantCookie(ben.id, room.id)), endpoint, NAT_IP).allowed).toBe(true);
    expect(checkRateLimit(request(), endpoint, NAT_IP).allowed).toBe(true);
  });
});
