import { data, useLoaderData, useParams, useSearchParams } from 'react-router';
import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { SharedProjectView } from '~/components/classroom/share/SharedProjectView.client';
import { SharedNotFound, SharedStatus } from '~/components/classroom/share/SharedStates';
import { getClassroomConfig } from '~/lib/.server/classroom/config';
import { getShare } from '~/lib/.server/classroom/shares';
import { t as translate, useT } from '~/lib/i18n';

/*
 * /s/:id — public read-only view of a shared project (FR-11). The loader only
 * returns the metadata (title for the tab, 404 status); the client fetches
 * the files from GET /api/classroom/share/:id so they are not inlined into
 * the HTML. `?present=1` hides the header for the beamer (FR-13).
 */

interface ShareMeta {
  id: string;
  title: string;
  authorName: string;
  createdAt: number;
  roomSlug: string;
}

export async function loader({ params, context }: LoaderFunctionArgs) {
  if (!getClassroomConfig(context?.cloudflare?.env).enabled) {
    return data({ share: null as ShareMeta | null }, { status: 404 });
  }

  const share = getShare(params.id ?? '');

  if (!share) {
    return data({ share: null as ShareMeta | null }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const meta: ShareMeta = {
    id: share.id,
    title: share.title,
    authorName: share.authorName,
    createdAt: share.createdAt,
    roomSlug: share.roomSlug,
  };

  return data({ share: meta as ShareMeta | null }, { headers: { 'Cache-Control': 'no-store' } });
}

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData?.share ? loaderData.share.title : translate('Shared project not found.') },
  { name: 'robots', content: 'noindex' },
];

export default function SharedProjectRoute() {
  const t = useT();
  const { share } = useLoaderData<typeof loader>();
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const present = searchParams.get('present') === '1';

  return (
    <div className="flex flex-col h-full w-full bg-bolt-elements-background-depth-1">
      {share ? (
        <ClientOnly fallback={<SharedStatus icon="loading" title={t('Loading project…')} />}>
          {() => <SharedProjectView id={id} present={present} />}
        </ClientOnly>
      ) : (
        <SharedNotFound />
      )}
    </div>
  );
}
