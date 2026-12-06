import type { LoaderFunctionArgs } from 'react-router';
import { isClassroomMode } from '~/lib/.server/classroom/config';
import { checkDb } from '~/lib/.server/classroom/db';

export const loader = async ({ request: _request }: LoaderFunctionArgs) => {
  // Code-Raum: the app is only healthy when its database answers.
  if (isClassroomMode()) {
    const dbOk = checkDb();

    return Response.json(
      { status: dbOk ? 'healthy' : 'unhealthy', db: dbOk ? 'ok' : 'error', timestamp: new Date().toISOString() },
      { status: dbOk ? 200 : 503 },
    );
  }

  return Response.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
};
