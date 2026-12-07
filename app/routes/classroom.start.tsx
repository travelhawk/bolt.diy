import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { StartPage } from '~/components/classroom/participant/ParticipantPages';
import { startPageLoader } from '~/lib/.server/classroom/participant-pages';
import { APP_NAME } from '~/lib/classroom/brand';

export const meta: MetaFunction = () => [{ title: APP_NAME }];

/** /start: landing page for visitors without a room session (classroom mode only). */
export const loader = ({ request, context }: LoaderFunctionArgs) => startPageLoader(request, context?.cloudflare?.env);

export default function ClassroomStartRoute() {
  return <StartPage />;
}
