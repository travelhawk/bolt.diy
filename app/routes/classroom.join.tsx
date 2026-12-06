import { useLoaderData, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { JoinPage, ParticipantPageShell } from '~/components/classroom/participant/ParticipantPages';
import { useParticipant } from '~/components/classroom/participant/classroom-chat';
import type { JoinPageData } from '~/components/classroom/participant/join';
import { getJoinPageData } from '~/lib/.server/classroom/participant-pages';
import { APP_NAME } from '~/lib/classroom/brand';
import { useT } from '~/lib/i18n';

export const meta: MetaFunction<typeof loader> = ({ loaderData: data }) => {
  const name = data?.room.state === 'open' || data?.room.state === 'closed' ? data.room.name : '';

  return [{ title: name ? `${name} | ${APP_NAME}` : APP_NAME }, { name: 'robots', content: 'noindex' }];
};

/** /r/:slug: room name and state for the join form (FR-07). */
export const loader = ({ params, context }: LoaderFunctionArgs): JoinPageData =>
  getJoinPageData(params.slug, context?.cloudflare?.env);

export default function ClassroomJoinRoute() {
  const data = useLoaderData<typeof loader>();
  const session = useParticipant();

  return <JoinPage data={data} session={session} />;
}

export function ErrorBoundary() {
  const t = useT();

  return (
    <ParticipantPageShell>
      <p role="alert" className="text-center text-sm text-bolt-elements-textSecondary">
        {t('Something went wrong. Please try again.')}
      </p>
    </ParticipantPageShell>
  );
}
