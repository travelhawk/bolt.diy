import { gunzipSync, gzipSync } from 'node:zlib';
import { randomId } from './auth';
import { getDb } from './db';
import { ClassroomError, errors } from './errors';
import { logEvent, logWarn } from './log';
import { findRoomTaskId } from './tasks';
import type { AdminShareSummary, SharedFiles, SharedProject, ShareSummary } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Shared project snapshots (FR-11, FR-13). Immutable: re-sharing creates a
 * new id. Ids are 22-char random base64url (128 bit), so links are not
 * guessable. Content is stored gzipped.
 */

export const MAX_SHARE_FILES = 5000;

/** Default cap on the total size of all shares of one room (SHARE_ROOM_MAX_BYTES). */
export const DEFAULT_SHARE_ROOM_MAX_BYTES = 200 * 1024 * 1024;

/**
 * Total share size allowed per room, in bytes (paths + contents, like
 * SHARE_MAX_BYTES). Protects the disk of the single server from share spam.
 */
export function getShareRoomMaxBytes(): number {
  const raw = typeof process !== 'undefined' ? process.env?.SHARE_ROOM_MAX_BYTES?.trim() : undefined;
  const value = raw ? Number(raw) : NaN;

  return Number.isFinite(value) && value >= 1 ? value : DEFAULT_SHARE_ROOM_MAX_BYTES;
}

const MAX_PATH_LENGTH = 512;

export function shareUrl(id: string, origin: string, publicUrl?: string): string {
  return `${publicUrl ?? origin}/s/${id}`;
}

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1).replace('.', ',')} MB`;
}

export function tooLargeError(maxBytes: number): ClassroomError {
  return new ClassroomError(
    413,
    'too_large',
    t('The project is too large to share (max. {size}). Remove large files and try again.', {
      size: formatMb(maxBytes),
    }),
  );
}

export function roomStorageFullError(maxBytes: number): ClassroomError {
  return new ClassroomError(
    413,
    'room_storage_full',
    t('The storage for shared projects in this room is full (max. {size}). Ask the leader to delete old shares.', {
      size: formatMb(maxBytes),
    }),
  );
}

/** Bytes of all current shares of a room. */
export function getRoomShareBytes(roomId: string): number {
  const row = getDb()
    .prepare('SELECT COALESCE(SUM(size_bytes), 0) AS total FROM shares WHERE room_id = ? AND deleted_at IS NULL')
    .get(roomId) as { total: number | bigint } | undefined;

  return Number(row?.total ?? 0);
}

function invalidFiles() {
  return new ClassroomError(
    400,
    'invalid_files',
    t('The project contains invalid files. Please reload the page and try again.'),
    { field: 'files' },
  );
}

function isSafePath(path: string): boolean {
  if (!path || path.length > MAX_PATH_LENGTH || path.includes('\0') || path.includes('\\')) {
    return false;
  }

  return !path.split('/').some((segment) => segment === '..');
}

/**
 * Validate the file map and compute its size in bytes (paths + contents,
 * UTF-8). Throws 400 for malformed input and 413 above `maxBytes`.
 */
export function validateShareFiles(value: unknown, maxBytes: number): { files: SharedFiles; sizeBytes: number } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalidFiles();
  }

  const entries = Object.entries(value as Record<string, unknown>);

  if (entries.length === 0) {
    throw new ClassroomError(400, 'empty_project', t('The project has no files to share.'), { field: 'files' });
  }

  if (entries.length > MAX_SHARE_FILES) {
    throw tooLargeError(maxBytes);
  }

  const files: SharedFiles = {};

  let sizeBytes = 0;

  for (const [rawPath, file] of entries) {
    const path = rawPath.replace(/^\/+/, '');

    if (!isSafePath(path) || typeof file !== 'object' || file === null) {
      throw invalidFiles();
    }

    const { content, isBinary } = file as { content?: unknown; isBinary?: unknown };

    if (typeof content !== 'string' || (isBinary !== undefined && typeof isBinary !== 'boolean')) {
      throw invalidFiles();
    }

    sizeBytes += Buffer.byteLength(path, 'utf8') + Buffer.byteLength(content, 'utf8');

    if (sizeBytes > maxBytes) {
      throw tooLargeError(maxBytes);
    }

    files[path] = { content, isBinary: isBinary === true };
  }

  return { files, sizeBytes };
}

export function normalizeShareTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

  if (title.length > 120) {
    throw new ClassroomError(400, 'invalid_input', t('Please enter a title with at most 120 characters.'), {
      field: 'title',
    });
  }

  return title || t('Untitled project');
}

export function createShare(input: {
  roomId: string;
  participantId: string | null;
  title: unknown;
  files: unknown;
  maxBytes: number;
  roomMaxBytes?: number;
  now?: number;

  /** Task of the same room (FR-17); unknown or foreign ids are stored as "without task". */
  taskId?: unknown;
}): { id: string; sizeBytes: number; taskId: string | null } {
  const title = normalizeShareTitle(input.title);
  const { files, sizeBytes } = validateShareFiles(input.files, input.maxBytes);
  const roomMaxBytes = input.roomMaxBytes ?? getShareRoomMaxBytes();

  if (getRoomShareBytes(input.roomId) + sizeBytes > roomMaxBytes) {
    logWarn('share_room_full', { room: input.roomId });
    throw roomStorageFullError(roomMaxBytes);
  }

  const id = randomId(16);
  const gz = gzipSync(Buffer.from(JSON.stringify(files), 'utf8'));
  const taskId = findRoomTaskId(input.roomId, input.taskId);

  getDb()
    .prepare(
      `INSERT INTO shares (id, room_id, participant_id, title, files_gz, size_bytes, created_at, deleted_at, task_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(id, input.roomId, input.participantId, title, gz, sizeBytes, input.now ?? Date.now(), taskId);
  logEvent('share_created', { room: input.roomId, share: id, bytes: sizeBytes });

  return { id, sizeBytes, taskId };
}

interface ShareRow {
  id: string;
  room_id: string;
  participant_id: string | null;
  title: string;
  files_gz?: Uint8Array;
  size_bytes: number;
  created_at: number;
  author_name: string | null;
  room_slug: string;
  task_id?: string | null;
  task_title?: string | null;
}

const AUTHOR_FALLBACK = '';

/** A shared project with files, or null when deleted or its room is gone. */
export function getShare(id: string): (SharedProject & { roomId: string }) | null {
  if (typeof id !== 'string' || !/^[\w-]{10,64}$/.test(id)) {
    return null;
  }

  const row = getDb()
    .prepare(
      `SELECT s.*, p.name AS author_name, r.slug AS room_slug
       FROM shares s
       JOIN rooms r ON r.id = s.room_id
       LEFT JOIN participants p ON p.id = s.participant_id
       WHERE s.id = ? AND s.deleted_at IS NULL`,
    )
    .get(id) as ShareRow | undefined;

  if (!row?.files_gz) {
    return null;
  }

  const files = JSON.parse(gunzipSync(row.files_gz).toString('utf8')) as SharedFiles;

  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    authorName: row.author_name ?? AUTHOR_FALLBACK,
    roomSlug: row.room_slug,
    roomId: row.room_id,
    files,
  };
}

export function requireShare(id: string) {
  const share = getShare(id);

  if (!share) {
    throw errors.shareNotFound();
  }

  return share;
}

/** Gallery filter (FR-13, FR-17): all, one task, or shares without task. */
export type ShareTaskFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'task'; taskId: string };

/** `?task=` query value: missing/empty = all, `none` = without task, else a task id. */
export function parseShareTaskFilter(value: string | null): ShareTaskFilter {
  const text = value?.trim() ?? '';

  if (!text) {
    return { kind: 'all' };
  }

  return text === 'none' ? { kind: 'none' } : { kind: 'task', taskId: text };
}

/** Gallery list for a room (newest first, without files). */
export function listRoomShares(
  roomId: string,
  origin: string,
  publicUrl?: string,
  filter: ShareTaskFilter = { kind: 'all' },
): ShareSummary[] {
  const taskClause =
    filter.kind === 'none' ? 'AND s.task_id IS NULL' : filter.kind === 'task' ? 'AND s.task_id = ?' : '';

  const args = filter.kind === 'task' ? [roomId, filter.taskId] : [roomId];

  const rows = getDb()
    .prepare(
      `SELECT s.id, s.room_id, s.participant_id, s.title, s.size_bytes, s.created_at, s.task_id,
         p.name AS author_name, r.slug AS room_slug, t.title AS task_title
       FROM shares s
       JOIN rooms r ON r.id = s.room_id
       LEFT JOIN participants p ON p.id = s.participant_id
       LEFT JOIN tasks t ON t.id = s.task_id
       WHERE s.room_id = ? AND s.deleted_at IS NULL ${taskClause}
       ORDER BY s.created_at DESC, s.rowid DESC`,
    )
    .all(...args) as unknown as ShareRow[];

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    authorName: row.author_name ?? AUTHOR_FALLBACK,
    participantId: row.participant_id,
    sizeBytes: row.size_bytes,
    url: shareUrl(row.id, origin, publicUrl),
    taskId: row.task_id ?? null,
    taskTitle: row.task_title ?? null,
  }));
}

/** Shares of all rooms, newest first, without files: the leader picks a task template from them (FR-19). */
export function listAllShares(origin: string, publicUrl?: string): AdminShareSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT s.id, s.room_id, s.participant_id, s.title, s.size_bytes, s.created_at, s.task_id,
         p.name AS author_name, r.slug AS room_slug, r.name AS room_name, t.title AS task_title
       FROM shares s
       JOIN rooms r ON r.id = s.room_id
       LEFT JOIN participants p ON p.id = s.participant_id
       LEFT JOIN tasks t ON t.id = s.task_id
       WHERE s.deleted_at IS NULL
       ORDER BY s.created_at DESC, s.rowid DESC`,
    )
    .all() as unknown as Array<ShareRow & { room_name: string }>;

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    authorName: row.author_name ?? AUTHOR_FALLBACK,
    participantId: row.participant_id,
    sizeBytes: row.size_bytes,
    url: shareUrl(row.id, origin, publicUrl),
    taskId: row.task_id ?? null,
    taskTitle: row.task_title ?? null,
    roomId: row.room_id,
    roomName: row.room_name,
  }));
}

/** Delete a share permanently. Returns false when it did not exist. */
export function deleteShare(id: string): boolean {
  const result = getDb().prepare('DELETE FROM shares WHERE id = ?').run(id);
  const deleted = Number(result.changes) > 0;

  if (deleted) {
    logEvent('share_deleted', { share: id });
  }

  return deleted;
}
