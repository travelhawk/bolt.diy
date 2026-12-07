import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { redirect } from 'react-router';
import { getClassroomConfig } from './config';
import { getDb } from './db';
import { errors } from './errors';
import { logWarn } from './log';

/*
 * Secrets and sessions (NFR-01).
 *
 * - Room passwords: scrypt hash for verification + AES-256-GCM copy so the
 *   admin can display them. Never stored in plaintext.
 * - Sessions: stateless signed cookies (HMAC-SHA256). Participant sessions
 *   are re-checked against the database on every request.
 */

export const ADMIN_COOKIE = 'cr_admin';
export const PARTICIPANT_COOKIE = 'cr_part';
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;
export const PARTICIPANT_SESSION_MS = 14 * 24 * 60 * 60 * 1000;

/* ---------- session secret ---------- */

let cachedSecret: { source: string; secret: Buffer } | undefined;

/**
 * SESSION_SECRET from env, otherwise a random key persisted in
 * `${DATA_DIR}/secret.key` (0600) so sessions and encrypted passwords survive
 * restarts. With DATA_DIR=:memory: the key lives only in this process.
 */
export function getSessionSecret(): Buffer {
  const config = getClassroomConfig();
  const source = config.sessionSecret ? `env:${config.sessionSecret}` : `dir:${config.dataDir}`;

  if (cachedSecret?.source === source) {
    return cachedSecret.secret;
  }

  let secret: Buffer;

  if (config.sessionSecret) {
    secret = createHash('sha256').update(config.sessionSecret).digest();
  } else if (config.dataDir === ':memory:') {
    secret = randomBytes(32);
  } else {
    const dir = resolve(config.dataDir);
    const file = join(dir, 'secret.key');

    if (existsSync(file)) {
      secret = Buffer.from(readFileSync(file, 'utf8').trim(), 'base64');
    } else {
      mkdirSync(dir, { recursive: true });
      secret = randomBytes(32);
      writeFileSync(file, secret.toString('base64'), { mode: 0o600 });

      try {
        chmodSync(file, 0o600);
      } catch {
        // not supported on every filesystem (e.g. Windows)
      }
    }

    if (secret.length < 32) {
      throw new Error('secret.key is invalid. Delete it or set SESSION_SECRET.');
    }
  }

  cachedSecret = { source, secret };

  return secret;
}

function deriveKey(purpose: string): Buffer {
  return createHmac('sha256', getSessionSecret()).update(`coderaum:${purpose}`).digest();
}

/* ---------- hashing ---------- */

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashSecret(secret: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(secret.normalize('NFC'), salt, 32, SCRYPT_PARAMS);

  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifySecret(secret: string, stored: string): boolean {
  const [scheme, saltText, hashText] = stored.split('$');

  if (scheme !== 'scrypt' || !saltText || !hashText) {
    return false;
  }

  const expected = Buffer.from(hashText, 'base64url');

  const actual = scryptSync(
    secret.normalize('NFC'),
    Buffer.from(saltText, 'base64url'),
    expected.length,
    SCRYPT_PARAMS,
  );

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Same check as verifySecret, but scrypt runs on the libuv thread pool, so a
 * flood of guesses cannot block the event loop for everyone else.
 */
export async function verifySecretAsync(secret: string, stored: string): Promise<boolean> {
  const [scheme, saltText, hashText] = stored.split('$');

  if (scheme !== 'scrypt' || !saltText || !hashText) {
    return false;
  }

  const expected = Buffer.from(hashText, 'base64url');

  const actual = await new Promise<Buffer>((resolve, reject) => {
    scrypt(secret.normalize('NFC'), Buffer.from(saltText, 'base64url'), expected.length, SCRYPT_PARAMS, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Constant-time comparison of two strings via their SHA-256 digests. */
export function safeEqual(a: string, b: string): boolean {
  const left = createHash('sha256').update(a.normalize('NFC')).digest();
  const right = createHash('sha256').update(b.normalize('NFC')).digest();

  return timingSafeEqual(left, right);
}

/* ---------- reversible encryption for room passwords ---------- */

export function encryptText(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey('password-enc'), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptText(payload: string): string | undefined {
  const [version, ivText, tagText, dataText] = payload.split(':');

  if (version !== 'v1' || !ivText || !tagText || dataText === undefined) {
    return undefined;
  }

  try {
    const decipher = createDecipheriv('aes-256-gcm', deriveKey('password-enc'), Buffer.from(ivText, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagText, 'base64url'));

    return Buffer.concat([decipher.update(Buffer.from(dataText, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}

/* ---------- signed cookie values ---------- */

function sign(data: string): string {
  return createHmac('sha256', deriveKey('cookie')).update(data).digest('base64url');
}

export function signPayload(payload: Record<string, unknown>): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${data}.${sign(data)}`;
}

export function verifyPayload<T extends Record<string, unknown>>(value: string | undefined): T | undefined {
  if (!value) {
    return undefined;
  }

  const dot = value.lastIndexOf('.');

  if (dot <= 0) {
    return undefined;
  }

  const data = value.slice(0, dot);
  const signature = Buffer.from(value.slice(dot + 1), 'base64url');
  const expected = Buffer.from(sign(data), 'base64url');

  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    return undefined;
  }

  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T & { exp?: unknown };

    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return undefined;
    }

    return payload;
  } catch {
    return undefined;
  }
}

/* ---------- cookie helpers ---------- */

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');

  if (!header) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const index = part.indexOf('=');

    if (index < 0) {
      continue;
    }

    if (part.slice(0, index).trim() === name) {
      const raw = part.slice(index + 1).trim();

      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }

  return undefined;
}

/** True when the browser talks https to us, directly or via a trusted TLS proxy. */
export function isSecureRequest(request: Request): boolean {
  try {
    if (new URL(request.url).protocol === 'https:') {
      return true;
    }
  } catch {
    // ignore
  }

  if (getClassroomConfig().trustProxy) {
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    return proto === 'https';
  }

  return false;
}

export function serializeCookie(request: Request, name: string, value: string, maxAgeMs: number): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeMs / 1000))}`,
  ];

  if (isSecureRequest(request)) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

export function clearCookie(request: Request, name: string): string {
  return serializeCookie(request, name, '', 0);
}

/* ---------- admin session ---------- */

export interface AdminSession {
  exp: number;
}

export function isAdminLoginEnabled(): boolean {
  return Boolean(getClassroomConfig().adminPassword);
}

export function checkAdminPassword(password: string): boolean {
  const expected = getClassroomConfig().adminPassword;

  if (!expected) {
    return false;
  }

  return safeEqual(password, expected);
}

export function createAdminCookie(request: Request, now = Date.now()): string {
  return serializeCookie(
    request,
    ADMIN_COOKIE,
    signPayload({ v: 1, a: 1, exp: now + ADMIN_SESSION_MS }),
    ADMIN_SESSION_MS,
  );
}

export function getAdminSession(request: Request): AdminSession | null {
  if (!isAdminLoginEnabled()) {
    return null;
  }

  const payload = verifyPayload<{ v: number; a: number; exp: number }>(readCookie(request, ADMIN_COOKIE));

  if (!payload || payload.v !== 1 || payload.a !== 1) {
    return null;
  }

  return { exp: payload.exp };
}

/**
 * Require an admin session. API requests get a 401 JSON error, page requests
 * a redirect to /admin/login.
 */
export function requireAdmin(request: Request): AdminSession {
  const session = getAdminSession(request);

  if (session) {
    return session;
  }

  const { pathname } = new URL(request.url);

  if (!pathname.startsWith('/api/')) {
    throw redirect('/admin/login');
  }

  throw errors.noAdminSession();
}

/* ---------- participant session ---------- */

export interface RoomRow {
  id: string;
  slug: string;
  name: string;
  leader: string;
  password_hash: string;
  password_enc: string;
  budget_total_usd: number;
  budget_person_usd: number;
  models_json: string;
  default_model: string;
  ends_at: number;
  closed_at: number | null;
  created_at: number;

  /** Change marker for room tasks (FR-17), bumped on every task or image change. */
  tasks_version?: number;
}

export interface ParticipantRow {
  id: string;
  room_id: string;
  name: string;
  name_key: string;
  created_at: number;
  last_seen_at: number;
}

export interface ParticipantSession {
  participant: ParticipantRow;
  room: RoomRow;
}

export function createParticipantCookie(
  request: Request,
  ids: { participantId: string; roomId: string },
  now = Date.now(),
): string {
  return serializeCookie(
    request,
    PARTICIPANT_COOKIE,
    signPayload({ v: 1, pid: ids.participantId, rid: ids.roomId, exp: now + PARTICIPANT_SESSION_MS }),
    PARTICIPANT_SESSION_MS,
  );
}

const LAST_SEEN_RESOLUTION_MS = 60 * 1000;

/** Participant + room for a valid `cr_part` cookie, re-checked in the database. */
export function getParticipantSession(request: Request): ParticipantSession | null {
  const payload = verifyPayload<{ v: number; pid: unknown; rid: unknown; exp: number }>(
    readCookie(request, PARTICIPANT_COOKIE),
  );

  if (!payload || payload.v !== 1 || typeof payload.pid !== 'string' || typeof payload.rid !== 'string') {
    return null;
  }

  const db = getDb();

  const participant = db
    .prepare('SELECT * FROM participants WHERE id = ? AND room_id = ?')
    .get(payload.pid, payload.rid) as ParticipantRow | undefined;

  if (!participant) {
    return null;
  }

  const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(payload.rid) as RoomRow | undefined;

  if (!room) {
    return null;
  }

  const now = Date.now();

  if (now - participant.last_seen_at > LAST_SEEN_RESOLUTION_MS) {
    try {
      db.prepare('UPDATE participants SET last_seen_at = ? WHERE id = ?').run(now, participant.id);
      participant.last_seen_at = now;
    } catch {
      logWarn('last_seen_update_failed');
    }
  }

  return { participant, room };
}

export function requireParticipant(request: Request): ParticipantSession {
  const session = getParticipantSession(request);

  if (!session) {
    throw errors.noSession();
  }

  return session;
}

/* ---------- misc ---------- */

/** Random URL-safe id, `bytes` of entropy (16 bytes = 22 chars). */
export function randomId(bytes = 16): string {
  return randomBytes(bytes).toString('base64url');
}
