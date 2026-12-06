import { redirect } from 'react-router';
import { getParticipantSession } from './auth';
import { getClassroomConfig } from './config';
import { logError } from './log';
import { getRoomBySlug, getRoomStatus } from './rooms';
import type { JoinPageData } from '~/components/classroom/participant/join';
import type { RoomStatus } from '~/lib/classroom/types';

/*
 * Server side of the participant pages: the editor gate (`/`, `/chat/:id`,
 * `/git`, `/starter`), the `/start` landing page and the `/r/:slug` join page.
 */

export const START_PATH = '/start';

function hasParticipantSession(request: Request): boolean {
  try {
    return getParticipantSession(request) !== null;
  } catch (error) {
    logError('participant_session_check_failed', error);
    return false;
  }
}

/**
 * Loader guard for editor routes. In classroom mode a visitor without a
 * participant session is sent to `/start`. Returns null so it can be used as
 * a loader directly.
 */
export function requireEditorSession(request: Request, env?: object): null {
  if (!getClassroomConfig(env).enabled) {
    return null;
  }

  if (!hasParticipantSession(request)) {
    throw redirect(START_PATH);
  }

  return null;
}

/** `/start` loader: nothing to show in plain mode or with a session, so go to the editor. */
export function startPageLoader(request: Request, env?: object): null {
  if (!getClassroomConfig(env).enabled || hasParticipantSession(request)) {
    throw redirect('/');
  }

  return null;
}

function toState(status: RoomStatus): 'open' | 'closed' {
  return status === 'closed' ? 'closed' : 'open';
}

/** `/r/:slug` loader data: room name and whether it can be joined. Never exposes secrets. */
export function getJoinPageData(slugParam: string | undefined, env?: object): JoinPageData {
  if (!getClassroomConfig(env).enabled) {
    throw redirect('/');
  }

  const slug = (slugParam ?? '').trim().toLowerCase().slice(0, 120);

  if (!slug) {
    return { slug, room: { state: 'not_found' } };
  }

  try {
    const room = getRoomBySlug(slug);

    if (!room) {
      return { slug, room: { state: 'not_found' } };
    }

    return { slug: room.slug, room: { state: toState(getRoomStatus(room)), name: room.name } };
  } catch (error) {
    logError('join_page_failed', error);
    return { slug, room: { state: 'error' } };
  }
}
