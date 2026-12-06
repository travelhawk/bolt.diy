import { redirect } from 'react-router';
import { getAdminSession, isAdminLoginEnabled, requireAdmin } from './auth';
import { getClassroomConfig } from './config';

/*
 * Loaders for the admin pages (/admin/*). Data comes from the admin APIs on
 * the client; the loaders only gate access on the server (FR-03).
 */

function assertClassroomMode(env?: object) {
  if (!getClassroomConfig(env).enabled) {
    throw new Response('Not found', { status: 404 });
  }
}

/** Admin page: 404 when classroom mode is off, redirect to /admin/login without a session. */
export function requireAdminPage(request: Request, env?: object): null {
  assertClassroomMode(env);
  requireAdmin(request);

  return null;
}

export interface AdminLoginPageData {
  enabled: boolean;
}

/** /admin/login: already signed in -> /admin. */
export function adminLoginPage(request: Request, env?: object): AdminLoginPageData {
  assertClassroomMode(env);

  if (getAdminSession(request)) {
    throw redirect('/admin');
  }

  return { enabled: isAdminLoginEnabled() };
}
