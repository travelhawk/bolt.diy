import type { LoaderFunction } from 'react-router';
import { classroomKeyRouteResponse } from '~/lib/.server/classroom/ai';
import { getApiKeysFromCookie } from '~/lib/api/cookies';

export const loader: LoaderFunction = async ({ request, context }) => {
  // Code-Raum: no provider keys in classroom mode.
  const classroomResponse = classroomKeyRouteResponse('export-api-keys', request, context?.cloudflare?.env);

  if (classroomResponse) {
    return classroomResponse;
  }

  /*
   * Export only keys supplied by this browser session. Server environment keys
   * belong to the deployment owner and must never be exposed to anonymous users.
   */
  const cookieHeader = request.headers.get('Cookie');
  const apiKeysFromCookie = getApiKeysFromCookie(cookieHeader);

  return Response.json(apiKeysFromCookie, {
    headers: { 'Cache-Control': 'no-store' },
  });
};
