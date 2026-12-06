import type { AiContext } from './context';
import { aiRateLimitedError, modelNotAllowedError } from './errors';
import { getParticipantSession, type RoomRow } from '~/lib/.server/classroom/auth';
import { assertBudgetAvailable, type UsageKind } from '~/lib/.server/classroom/budget';
import { getClassroomConfig } from '~/lib/.server/classroom/config';
import { errors } from '~/lib/.server/classroom/errors';
import { logWarn } from '~/lib/.server/classroom/log';
import { limiters } from '~/lib/.server/classroom/ratelimit';
import { getRoomStatus, parseRoomModels } from '~/lib/.server/classroom/rooms';

/*
 * Gate for every AI request in classroom mode (FR-08, FR-09, FR-10, NFR-04).
 * Order: session (401) -> room open (403) -> model allowlist (403) ->
 * budgets person -> room -> global (402) -> 30 requests/min per participant (429).
 * Budgets are a precheck only; a running request may finish (FR-09).
 */

/** Requested model if it is in the room allowlist; an empty request uses the room default. */
export function resolveRoomModel(room: RoomRow, requested: string | undefined): string {
  const allowed = parseRoomModels(room).map((model) => model.id);
  const wanted = requested?.trim() || room.default_model;

  if (!allowed.includes(wanted)) {
    logWarn('model_not_allowed', { room: room.id });
    throw modelNotAllowedError();
  }

  return wanted;
}

export function requireRoomAiAccess(
  request: Request,
  options: { kind: UsageKind; model?: string; now?: number },
): AiContext {
  const now = options.now ?? Date.now();
  const session = getParticipantSession(request);

  if (!session) {
    throw errors.noSession();
  }

  const { room, participant } = session;

  if (getRoomStatus(room, now) === 'closed') {
    logWarn('ai_room_closed', { room: room.id });
    throw errors.roomClosed();
  }

  const model = resolveRoomModel(room, options.model);

  assertBudgetAvailable(participant.id, now);

  const wait = limiters.aiPerParticipant.consume(participant.id, now);

  if (wait > 0) {
    logWarn('ai_rate_limited', { room: room.id, participant: participant.id });
    throw aiRateLimitedError(wait);
  }

  return {
    roomId: room.id,
    participantId: participant.id,
    kind: options.kind,
    model,
    roomModels: parseRoomModels(room),
    locale: getClassroomConfig().defaultLocale,
  };
}
