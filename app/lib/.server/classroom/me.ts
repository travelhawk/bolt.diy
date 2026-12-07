import { getAdminSession, getParticipantSession } from './auth';
import { getBudgetStatus } from './budget';
import { getClassroomConfig } from './config';
import { logError } from './log';
import { getCachedImageSupport } from './models';
import { getRoomStatus, parseRoomModels } from './rooms';
import type { ClassroomMe, ParticipantRoomModel, RoomModel } from '~/lib/classroom/types';
import { setLocale, type Locale } from '~/lib/i18n/t';

/**
 * Room models for participants with image support (FR-17): the flag stored
 * with the room, else the cached backend list. Unknown stays unknown (no
 * field), so the client follows the server rule in ai/routes.ts and only
 * holds back images for a model known to be text-only.
 */
export function toParticipantModels(models: RoomModel[]): ParticipantRoomModel[] {
  return models.map(({ supportsImages: stored, ...model }) => {
    const supportsImages = stored ?? getCachedImageSupport(model.id);
    return supportsImages === undefined ? model : { ...model, supportsImages };
  });
}

/** Payload of GET /api/classroom/me and the root loader's `classroom` field. */
export function getClassroomMe(request: Request): ClassroomMe {
  const session = getParticipantSession(request);
  const isAdmin = getAdminSession(request) !== null;

  if (session) {
    const budget = getBudgetStatus(session.participant.id);

    if (budget) {
      const { room, participant } = session;

      return {
        mode: 'participant',
        room: {
          id: room.id,
          slug: room.slug,
          name: room.name,
          models: toParticipantModels(parseRoomModels(room)),
          defaultModel: room.default_model,
          endsAt: room.ends_at,
          status: getRoomStatus(room),
        },
        participant: { id: participant.id, name: participant.name },
        budget,
        isAdmin,
      };
    }
  }

  return isAdmin ? { mode: 'admin' } : { mode: 'anonymous' };
}

export interface RootLoaderData {
  locale: Locale;

  /** null when CLASSROOM_MODE=off (plain bolt.diy). */
  classroom: ClassroomMe | null;
}

/** Data for the root route loader. Never throws: a DB problem falls back to anonymous. */
export function getRootLoaderData(request: Request, env?: object): RootLoaderData {
  const config = getClassroomConfig(env);
  setLocale(config.defaultLocale);

  if (!config.enabled) {
    return { locale: config.defaultLocale, classroom: null };
  }

  try {
    return { locale: config.defaultLocale, classroom: getClassroomMe(request) };
  } catch (error) {
    logError('root_loader_failed', error);
    return { locale: config.defaultLocale, classroom: { mode: 'anonymous' } };
  }
}
