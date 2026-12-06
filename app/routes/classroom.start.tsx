import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { StartPage } from '~/components/classroom/participant/ParticipantPages';
import { startPageLoader } from '~/lib/.server/classroom/participant-pages';

export const meta: MetaFunction = () => [{ title: 'Code-Raum' }];

/** /start: landing page for visitors without a room session (classroom mode only). */
export const loader = ({ request, context }: LoaderFunctionArgs) => startPageLoader(request, context?.cloudflare?.env);

export default function ClassroomStartRoute() {
  return <StartPage />;
}
