import { randomInt, randomUUID } from 'node:crypto';
import { decryptText, encryptText, hashSecret, verifySecretAsync, type ParticipantRow, type RoomRow } from './auth';
import { getClassroomConfig } from './config';
import { getDb, transaction } from './db';
import { ClassroomError, errors } from './errors';
import { logEvent, logWarn } from './log';
import { recordJoinRoomFailure, reserveJoinAttempt } from './ratelimit';
import { copyRoomTasks } from './tasks';
import type { AdminRoom, BackendModel, RoomModel, RoomStatus } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Rooms (FR-04, FR-05, FR-07): CRUD, duplicate, close, delete, passwords,
 * slugs and the join flow.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const LEADER_NAME = 'Leitung';

const RESERVED_NAME_KEYS = new Set(['leitung', 'leader', 'admin']);

/* ---------- status ---------- */

/** Effective close time: the earlier of closed_at and ends_at. */
export function effectiveCloseTime(room: Pick<RoomRow, 'ends_at' | 'closed_at'>): number {
  return room.closed_at === null || room.closed_at === undefined
    ? room.ends_at
    : Math.min(room.closed_at, room.ends_at);
}

export function getRoomStatus(room: Pick<RoomRow, 'ends_at' | 'closed_at'>, now = Date.now()): RoomStatus {
  return effectiveCloseTime(room) <= now ? 'closed' : 'active';
}

export function getDeleteAt(room: Pick<RoomRow, 'ends_at' | 'closed_at'>, now = Date.now()): number | null {
  if (getRoomStatus(room, now) !== 'closed') {
    return null;
  }

  return effectiveCloseTime(room) + getClassroomConfig().retentionDays * DAY_MS;
}

export function parseRoomModels(room: Pick<RoomRow, 'models_json'>): RoomModel[] {
  try {
    const parsed = JSON.parse(room.models_json) as unknown;
    return Array.isArray(parsed) ? (parsed as RoomModel[]) : [];
  } catch {
    return [];
  }
}

/* ---------- passwords and slugs ---------- */

const PASSWORD_WORDS = [
  'apfel',
  'ast',
  'bach',
  'ball',
  'baum',
  'berg',
  'birne',
  'blatt',
  'blume',
  'boot',
  'brot',
  'burg',
  'dach',
  'dorf',
  'ente',
  'erde',
  'falke',
  'feder',
  'feld',
  'fisch',
  'fluss',
  'fuchs',
  'gabel',
  'gans',
  'garten',
  'glas',
  'gras',
  'hafen',
  'hase',
  'haus',
  'heft',
  'himmel',
  'honig',
  'hut',
  'igel',
  'insel',
  'jacke',
  'kamm',
  'katze',
  'kerze',
  'kiwi',
  'koffer',
  'krone',
  'kuchen',
  'lampe',
  'laub',
  'licht',
  'lowe',
  'luft',
  'mantel',
  'maus',
  'meer',
  'melone',
  'milch',
  'mond',
  'moos',
  'nebel',
  'nest',
  'nuss',
  'ofen',
  'orgel',
  'palme',
  'papier',
  'pilz',
  'pinsel',
  'quelle',
  'rabe',
  'regen',
  'ring',
  'rose',
  'sand',
  'schaf',
  'see',
  'segel',
  'sonne',
  'stern',
  'stift',
  'stuhl',
  'tal',
  'tanne',
  'teich',
  'tiger',
  'tisch',
  'tor',
  'turm',
  'vogel',
  'wal',
  'wald',
  'wiese',
  'wind',
  'wolke',
  'wolle',
  'zebra',
  'zelt',
  'zug',
  'adler',
  'anker',
  'biene',
  'dose',
  'eule',
  'farn',
  'geige',
  'hof',
  'kakao',
  'kino',
  'knopf',
  'leiter',
  'mais',
  'nadel',
  'oase',
  'perle',
  'pfeil',
  'rad',
  'rakete',
  'robbe',
  'salz',
  'seil',
  'sofa',
  'spiegel',
  'stein',
  'strand',
  'tasse',
  'traube',
  'uhr',
  'vase',
  'welle',
  'ziege',
  'zitrone',
];

/** Readable room password like `kiwi-4721-mond` (about 27 bits; joins are rate limited). */
export function generateRoomPassword(): string {
  const word = () => PASSWORD_WORDS[randomInt(PASSWORD_WORDS.length)];
  const digits = String(randomInt(1000, 10000));

  return `${word()}-${digits}-${word()}`;
}

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomSuffix(length: number) {
  let out = '';

  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  }

  return out;
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
}

/** Unique slug: name prefix plus a random suffix, e.g. `code-night-x7k2`. */
export function generateSlug(name: string): string {
  const db = getDb();
  const prefix = slugify(name);

  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = randomSuffix(attempt < 10 ? 4 : 6);
    const slug = prefix ? `${prefix}-${suffix}` : `raum-${suffix}`;

    if (!db.prepare('SELECT 1 FROM rooms WHERE slug = ?').get(slug)) {
      return slug;
    }
  }

  throw new Error('Could not generate a unique slug');
}

export function validatePassword(value: unknown): string {
  const password = typeof value === 'string' ? value.trim() : '';

  if (password.length < 4 || password.length > 64) {
    throw invalid('password', t('The password must have 4 to 64 characters.'));
  }

  return password;
}

/* ---------- validation (FR-04) ---------- */

export interface RoomInput {
  name: string;
  leader: string;
  budgetTotalUsd: number;
  budgetPersonUsd: number;
  models: RoomModel[];
  defaultModel: string;
  endsAt: number;
}

function invalid(field: string, message: string) {
  return new ClassroomError(400, 'invalid_input', message, { field });
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function asNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    return Number(value.replace(',', '.'));
  }

  return Number.NaN;
}

function asTimestamp(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : Date.parse(value);
  }

  return Number.NaN;
}

/** Backend models by id: a name, or name and image support (FR-17). */
export type AvailableModels = Map<string, string | Pick<BackendModel, 'name' | 'supportsImages'>>;

export function toAvailableModels(models: BackendModel[]): AvailableModels {
  return new Map(models.map((model) => [model.id, { name: model.name, supportsImages: model.supportsImages }]));
}

function availableName(available: AvailableModels | null, id: string): string | undefined {
  const entry = available?.get(id);
  return typeof entry === 'string' ? entry : entry?.name;
}

/*
 * Image support comes from the backend list when there is one. Without a list
 * (duplicate, PATCH without models) the models are server data from the room
 * row, so the stored flag is kept. Client input never sets it.
 */
function imageSupport(available: AvailableModels | null, id: string, stored: unknown): boolean | undefined {
  if (available) {
    const entry = available.get(id);
    return typeof entry === 'object' ? entry.supportsImages : undefined;
  }

  return typeof stored === 'boolean' ? stored : undefined;
}

function normalizeModels(value: unknown, available: AvailableModels | null): RoomModel[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) {
    throw invalid('models', t('Please choose 1 to 3 models.'));
  }

  const seen = new Set<string>();

  return value.map((entry) => {
    const raw = typeof entry === 'string' ? { id: entry } : (entry as Record<string, unknown> | null);
    const id = asText(raw?.id);

    if (!id) {
      throw invalid('models', t('Please choose 1 to 3 models.'));
    }

    if (available && !available.has(id)) {
      throw invalid(
        'models',
        t('The model {model} is not available. Please choose a model from the list.', { model: id }),
      );
    }

    if (seen.has(id)) {
      throw invalid('models', t('Each model may only be chosen once.'));
    }

    seen.add(id);

    const label = asText(raw?.label) || availableName(available, id) || id;
    const description = asText(raw?.description);

    if (label.length > 80 || description.length > 80) {
      throw invalid('models', t('Model names and descriptions may have at most 80 characters.'));
    }

    const supportsImages = imageSupport(available, id, raw?.supportsImages);

    return supportsImages === undefined ? { id, label, description } : { id, label, description, supportsImages };
  });
}

/**
 * Validate a full room input (create) or a patch merged onto an existing room.
 *
 * @param availableModels backend model ids -> names; null skips the list check
 * @param checkEndsAt require ends_at in the future (create, or when changed)
 */
export function validateRoomInput(
  input: Record<string, unknown>,
  options: { availableModels: AvailableModels | null; now?: number; checkEndsAt?: boolean },
): RoomInput {
  const now = options.now ?? Date.now();
  const name = asText(input.name);

  if (name.length < 1 || name.length > 80) {
    throw invalid('name', t('Please enter a room name (1 to 80 characters).'));
  }

  const leader = asText(input.leader);

  if (leader.length > 80) {
    throw invalid('leader', t('The leader name may have at most 80 characters.'));
  }

  const budgetTotalUsd = asNumber(input.budgetTotalUsd);

  if (!Number.isFinite(budgetTotalUsd) || budgetTotalUsd <= 0 || budgetTotalUsd > 1_000_000) {
    throw invalid('budgetTotalUsd', t('The total budget must be greater than 0.'));
  }

  const budgetPersonUsd = asNumber(input.budgetPersonUsd);

  if (!Number.isFinite(budgetPersonUsd) || budgetPersonUsd <= 0) {
    throw invalid('budgetPersonUsd', t('The budget per person must be greater than 0.'));
  }

  if (budgetPersonUsd > budgetTotalUsd) {
    throw invalid('budgetPersonUsd', t('The budget per person must not exceed the total budget.'));
  }

  const models = normalizeModels(input.models, options.availableModels);
  const defaultModel = asText(input.defaultModel) || models[0].id;

  if (!models.some((model) => model.id === defaultModel)) {
    throw invalid('defaultModel', t('The default model must be one of the chosen models.'));
  }

  const endsAt = validateEndsAt(input.endsAt, { now, requireFuture: options.checkEndsAt ?? true });

  return { name, leader, budgetTotalUsd, budgetPersonUsd, models, defaultModel, endsAt };
}

/** Parse an end date (ms or ISO string). Must lie in the future unless `requireFuture` is false. */
export function validateEndsAt(value: unknown, options: { now?: number; requireFuture?: boolean } = {}): number {
  const endsAt = asTimestamp(value);

  if (!Number.isFinite(endsAt) || ((options.requireFuture ?? true) && endsAt <= (options.now ?? Date.now()))) {
    throw invalid('endsAt', t('Please choose an end date in the future.'));
  }

  return Math.round(endsAt);
}

/* ---------- reads ---------- */

export function getRoom(id: string): RoomRow | undefined {
  return getDb().prepare('SELECT * FROM rooms WHERE id = ?').get(id) as RoomRow | undefined;
}

export function getRoomBySlug(slug: string): RoomRow | undefined {
  return getDb().prepare('SELECT * FROM rooms WHERE slug = ?').get(slug.trim().toLowerCase()) as RoomRow | undefined;
}

export function requireRoom(id: string): RoomRow {
  const room = getRoom(id);

  if (!room) {
    throw errors.roomNotFound();
  }

  return room;
}

/** Decrypted room password for admin display (undefined if the key changed). */
export function getRoomPassword(room: RoomRow): string | undefined {
  return decryptText(room.password_enc);
}

export function joinUrl(slug: string, origin: string): string {
  return `${getClassroomConfig().publicUrl ?? origin}/r/${slug}`;
}

interface RoomStats {
  spentUsd: number;
  requestCount: number;
  participantCount: number;
  shareCount: number;
}

function getRoomStats(roomId: string): RoomStats {
  const db = getDb();

  const usage = db
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS spent, COUNT(*) AS requests FROM usage WHERE room_id = ?')
    .get(roomId) as { spent: number; requests: number };

  const participants = db.prepare('SELECT COUNT(*) AS n FROM participants WHERE room_id = ?').get(roomId) as {
    n: number;
  };

  const shares = db
    .prepare('SELECT COUNT(*) AS n FROM shares WHERE room_id = ? AND deleted_at IS NULL')
    .get(roomId) as {
    n: number;
  };

  return {
    spentUsd: usage.spent,
    requestCount: Number(usage.requests),
    participantCount: Number(participants.n),
    shareCount: Number(shares.n),
  };
}

export function toAdminRoom(
  room: RoomRow,
  options: { origin: string; includePassword?: boolean; now?: number },
): AdminRoom {
  const now = options.now ?? Date.now();

  const result: AdminRoom = {
    id: room.id,
    slug: room.slug,
    name: room.name,
    leader: room.leader,
    budgetTotalUsd: room.budget_total_usd,
    budgetPersonUsd: room.budget_person_usd,
    models: parseRoomModels(room),
    defaultModel: room.default_model,
    endsAt: room.ends_at,
    closedAt: room.closed_at,
    createdAt: room.created_at,
    status: getRoomStatus(room, now),
    deleteAt: getDeleteAt(room, now),
    joinUrl: joinUrl(room.slug, options.origin),
    ...getRoomStats(room.id),
  };

  if (options.includePassword) {
    result.password = getRoomPassword(room) ?? '';
  }

  return result;
}

/** All rooms, active first, newest first. */
export function listRooms(): RoomRow[] {
  return getDb().prepare('SELECT * FROM rooms ORDER BY created_at DESC, rowid DESC').all() as unknown as RoomRow[];
}

/* ---------- writes ---------- */

function insertRoom(input: RoomInput, password: string, now: number): RoomRow {
  const db = getDb();
  const id = randomUUID();
  const slug = generateSlug(input.name);

  db.prepare(
    `INSERT INTO rooms (id, slug, name, leader, password_hash, password_enc, budget_total_usd, budget_person_usd,
       models_json, default_model, ends_at, closed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  ).run(
    id,
    slug,
    input.name,
    input.leader,
    hashSecret(password),
    encryptText(password),
    input.budgetTotalUsd,
    input.budgetPersonUsd,
    JSON.stringify(input.models),
    input.defaultModel,
    input.endsAt,
    now,
  );

  return requireRoom(id);
}

export function createRoom(input: RoomInput, now = Date.now()): { room: RoomRow; password: string } {
  const password = generateRoomPassword();
  const room = insertRoom(input, password, now);
  logEvent('room_created', { room: room.id, slug: room.slug });

  return { room, password };
}

/** Apply a validated patch. Closed rooms stay closed unless only ends_at expired and is moved forward. */
export function updateRoom(id: string, input: RoomInput): RoomRow {
  requireRoom(id);
  getDb()
    .prepare(
      `UPDATE rooms SET name = ?, leader = ?, budget_total_usd = ?, budget_person_usd = ?, models_json = ?,
         default_model = ?, ends_at = ? WHERE id = ?`,
    )
    .run(
      input.name,
      input.leader,
      input.budgetTotalUsd,
      input.budgetPersonUsd,
      JSON.stringify(input.models),
      input.defaultModel,
      input.endsAt,
      id,
    );
  logEvent('room_updated', { room: id });

  return requireRoom(id);
}

/** Room fields as a RoomInput-shaped object, to merge a PATCH onto. */
export function roomToInput(room: RoomRow): Record<string, unknown> {
  return {
    name: room.name,
    leader: room.leader,
    budgetTotalUsd: room.budget_total_usd,
    budgetPersonUsd: room.budget_person_usd,
    models: parseRoomModels(room),
    defaultModel: room.default_model,
    endsAt: room.ends_at,
  };
}

export function closeRoom(id: string, now = Date.now()): RoomRow {
  const room = requireRoom(id);

  if (room.closed_at === null) {
    getDb().prepare('UPDATE rooms SET closed_at = ? WHERE id = ?').run(now, id);
    logEvent('room_closed', { room: id });
  }

  return requireRoom(id);
}

/** Delete a room now. Participants, usage, shares, tasks and task images go with it (FK cascade). */
export function deleteRoom(id: string): void {
  requireRoom(id);
  getDb().prepare('DELETE FROM rooms WHERE id = ?').run(id);
  logEvent('room_deleted', { room: id });
}

/**
 * Copy all settings and the tasks, but not password, link and data (FR-04).
 * Copied tasks are drafts unless released at start (FR-17). An end date in
 * the past moves forward by the original room's duration (1 h to 7 days).
 */
export function duplicateRoom(
  id: string,
  overrides: { name?: string; endsAt?: number } = {},
  now = Date.now(),
): { room: RoomRow; password: string } {
  const source = requireRoom(id);

  let endsAt = overrides.endsAt ?? source.ends_at;

  if (endsAt <= now) {
    const duration = Math.min(7 * DAY_MS, Math.max(HOUR_MS, source.ends_at - source.created_at));
    endsAt = now + duration;
  }

  const input = validateRoomInput(
    {
      ...roomToInput(source),
      name: overrides.name ?? t('{name} (copy)', { name: source.name }).slice(0, 80),
      endsAt,
    },
    { availableModels: null, now },
  );

  const result = transaction(getDb(), () => {
    const created = createRoom(input, now);
    copyRoomTasks(source.id, created.room.id, now);

    return created;
  });
  logEvent('room_duplicated', { room: result.room.id, from: id });

  return result;
}

/** Set a new room password (generated when none is given). Returns the plain password once. */
export function setRoomPassword(id: string, password?: string): string {
  requireRoom(id);

  const next = password === undefined ? generateRoomPassword() : validatePassword(password);
  getDb()
    .prepare('UPDATE rooms SET password_hash = ?, password_enc = ? WHERE id = ?')
    .run(hashSecret(next), encryptText(next), id);
  logEvent('room_password_changed', { room: id });

  return next;
}

/* ---------- participants and join (FR-07) ---------- */

export function normalizeParticipantName(value: unknown): { name: string; nameKey: string } {
  const name =
    typeof value === 'string'
      ? value
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Cf}]/gu, '')
          .replace(/\s+/g, ' ')
          .trim()
      : '';

  if (name.length < 1 || [...name].length > 40) {
    throw new ClassroomError(400, 'invalid_name', t('Please enter a name with 1 to 40 characters.'), { field: 'name' });
  }

  return { name, nameKey: name.toLocaleLowerCase('de-DE') };
}

/** Find or create the participant with this name in the room (same name = same identity). */
export function upsertParticipant(roomId: string, name: string, nameKey: string, now = Date.now()): ParticipantRow {
  const db = getDb();

  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM participants WHERE room_id = ? AND name_key = ?')
      .get(roomId, nameKey) as ParticipantRow | undefined;

    if (existing) {
      db.prepare('UPDATE participants SET last_seen_at = ? WHERE id = ?').run(now, existing.id);
      return { ...existing, last_seen_at: now };
    }

    const id = randomUUID();
    db.prepare(
      'INSERT INTO participants (id, room_id, name, name_key, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, roomId, name, nameKey, now, now);

    return { id, room_id: roomId, name, name_key: nameKey, created_at: now, last_seen_at: now };
  });
}

/**
 * Join a room with password and name. Order: name -> room -> rate limit ->
 * status -> password. Failed passwords count towards the rate limit.
 */
export async function joinRoom(
  input: { slug: unknown; password: unknown; name: unknown; ip?: string },
  now = Date.now(),
): Promise<{ room: RoomRow; participant: ParticipantRow }> {
  const { name, nameKey } = normalizeParticipantName(input.name);

  if (RESERVED_NAME_KEYS.has(nameKey)) {
    throw new ClassroomError(400, 'invalid_name', t('This name is reserved. Please choose another name.'), {
      field: 'name',
    });
  }

  const slug = typeof input.slug === 'string' ? input.slug : '';
  const room = slug ? getRoomBySlug(slug) : undefined;

  if (!room) {
    throw errors.roomNotFound(true);
  }

  if (getRoomStatus(room, now) === 'closed') {
    throw errors.roomClosed();
  }

  const password = typeof input.password === 'string' ? input.password.trim() : '';

  /*
   * The attempt is reserved against the client's own failure bucket before the
   * async password check, so parallel guesses cannot all slip past the limit.
   * A correct password releases it. Shared limits (per room) only turn further
   * failures into 429, so outsiders cannot lock the class out.
   */
  const release = reserveJoinAttempt(input.ip, room.id, now);
  const valid = !!password && password.length <= 200 && (await verifySecretAsync(password, room.password_hash));

  if (!valid) {
    logWarn('join_failed', { room: room.id, reason: 'wrong_password' });
    recordJoinRoomFailure(room.id, now);
    throw new ClassroomError(401, 'wrong_password', t('Wrong password. Please check it and try again.'), {
      field: 'password',
    });
  }

  release();

  const participant = upsertParticipant(room.id, name, nameKey, now);
  logEvent('participant_joined', { room: room.id, participant: participant.id });

  return { room, participant };
}

/** Admin opens the room as participant "Leitung" without password. */
export function joinAsLeader(roomId: string, now = Date.now()): { room: RoomRow; participant: ParticipantRow } {
  const room = requireRoom(roomId);
  const participant = upsertParticipant(room.id, LEADER_NAME, LEADER_NAME.toLocaleLowerCase('de-DE'), now);
  logEvent('leader_joined', { room: room.id });

  return { room, participant };
}
