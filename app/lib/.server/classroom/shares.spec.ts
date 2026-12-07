import { describe, expect, it, vi } from 'vitest';
import { getDb } from './db';
import type { ClassroomError } from './errors';
import { createRoom, deleteRoom, joinAsLeader } from './rooms';
import {
  createShare,
  DEFAULT_SHARE_ROOM_MAX_BYTES,
  deleteShare,
  getRoomShareBytes,
  getShare,
  getShareRoomMaxBytes,
  listRoomShares,
  validateShareFiles,
} from './shares';
import { captureError, roomInput, useClassroomTestEnv } from './test-helpers';

const FILES = {
  'index.html': { content: '<h1>Hallo Welt</h1>', isBinary: false },
  'src/main.js': { content: 'console.log("äöü")', isBinary: false },
  'logo.png': { content: 'iVBORw0KGgo=', isBinary: true },
};

function setup() {
  const { room } = createRoom(roomInput());
  const { participant } = joinAsLeader(room.id);

  return { room, participant };
}

describe('shares', () => {
  useClassroomTestEnv();

  it('stores a gzipped snapshot with an unguessable id and returns it', () => {
    const { room, participant } = setup();

    const { id, sizeBytes } = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: '  Meine   Seite ',
      files: FILES,
      maxBytes: 10_000,
    });

    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(sizeBytes).toBeGreaterThan(0);

    const share = getShare(id)!;
    expect(share).toMatchObject({ title: 'Meine Seite', authorName: 'Leitung', roomSlug: room.slug });
    expect(share.files).toEqual(FILES);

    const stored = getDb().prepare('SELECT files_gz FROM shares WHERE id = ?').get(id) as { files_gz: Uint8Array };
    expect(Buffer.from(stored.files_gz).subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));
  });

  it('creates a new immutable snapshot on every share', () => {
    const { room, participant } = setup();

    const first = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'v1',
      files: FILES,
      maxBytes: 10_000,
    });
    const second = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'v2',
      files: FILES,
      maxBytes: 10_000,
    });

    expect(second.id).not.toBe(first.id);
    expect(getShare(first.id)?.title).toBe('v1');
    expect(listRoomShares(room.id, 'http://localhost').map((share) => share.title)).toEqual(['v2', 'v1']);
  });

  it('caps the total share size per room with a German 413', () => {
    const { room, participant } = setup();
    const other = setup();

    const share = (roomId: string, size: number) =>
      createShare({
        roomId,
        participantId: null,
        title: 'x',
        files: { 'a.txt': { content: 'x'.repeat(size), isBinary: false } },
        maxBytes: 10_000,
        roomMaxBytes: 2_500,
      });

    share(room.id, 1_000);
    share(room.id, 1_000);
    expect(getRoomShareBytes(room.id)).toBe(2_010);

    const error = captureError(() => share(room.id, 1_000)) as ClassroomError;
    expect(error.statusCode).toBe(413);
    expect(error.code).toBe('room_storage_full');
    expect(error.message).toContain('voll');
    expect(listRoomShares(room.id, 'http://localhost')).toHaveLength(2);

    // Other rooms are not affected; deleting frees space.
    expect(() => share(other.room.id, 1_000)).not.toThrow();

    const [first] = listRoomShares(room.id, 'http://localhost');
    deleteShare(first.id);
    expect(() => share(room.id, 1_000)).not.toThrow();
    expect(participant.id).toBeTruthy();
  });

  it('reads SHARE_ROOM_MAX_BYTES with a 200 MB default', () => {
    vi.stubEnv('SHARE_ROOM_MAX_BYTES', '');
    expect(getShareRoomMaxBytes()).toBe(DEFAULT_SHARE_ROOM_MAX_BYTES);
    expect(DEFAULT_SHARE_ROOM_MAX_BYTES).toBe(200 * 1024 * 1024);
    vi.stubEnv('SHARE_ROOM_MAX_BYTES', '5000');
    expect(getShareRoomMaxBytes()).toBe(5000);
    vi.stubEnv('SHARE_ROOM_MAX_BYTES', 'viel');
    expect(getShareRoomMaxBytes()).toBe(DEFAULT_SHARE_ROOM_MAX_BYTES);
  });

  it('rejects projects over the size limit with a German 413 (FR-11)', () => {
    const error = captureError(() =>
      validateShareFiles({ 'big.txt': { content: 'x'.repeat(2 * 1024 * 1024), isBinary: false } }, 1024 * 1024),
    ) as ClassroomError;

    expect(error.statusCode).toBe(413);
    expect(error.code).toBe('too_large');
    expect(error.message).toContain('1 MB');
    expect(error.message).toContain('zu groß');
  });

  it('counts bytes, not characters', () => {
    expect(validateShareFiles({ 'a.txt': { content: 'ä', isBinary: false } }, 100).sizeBytes).toBe(5 + 2);
    expect(() => validateShareFiles({ 'a.txt': { content: '€€', isBinary: false } }, 8)).toThrow();
  });

  it.each([
    [null],
    [[]],
    [{ '../etc/passwd': { content: 'x', isBinary: false } }],
    [{ 'a\\b.txt': { content: 'x', isBinary: false } }],
    [{ 'a.txt': { content: 1, isBinary: false } }],
    [{ 'a.txt': 'x' }],
  ])('rejects malformed file maps %#', (files) => {
    const error = captureError(() => validateShareFiles(files, 1000)) as ClassroomError;
    expect(error.statusCode).toBe(400);
  });

  it('rejects an empty project', () => {
    expect((captureError(() => validateShareFiles({}, 1000)) as ClassroomError).code).toBe('empty_project');
  });

  it('returns null after delete and after the room is deleted (FR-05, FR-13)', () => {
    const { room, participant } = setup();

    const a = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'a',
      files: FILES,
      maxBytes: 10_000,
    });
    const b = createShare({
      roomId: room.id,
      participantId: participant.id,
      title: 'b',
      files: FILES,
      maxBytes: 10_000,
    });

    expect(deleteShare(a.id)).toBe(true);
    expect(deleteShare(a.id)).toBe(false);
    expect(getShare(a.id)).toBeNull();
    expect(getShare(b.id)).not.toBeNull();

    deleteRoom(room.id);
    expect(getShare(b.id)).toBeNull();
    expect(getShare('not-a-valid-id!')).toBeNull();
  });
});
