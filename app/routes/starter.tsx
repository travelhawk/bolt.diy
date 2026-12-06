import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { StarterTemplateImport } from '~/components/chat/StarterTemplateImport.client';
import { Header } from '~/components/header/Header';
import BackgroundRays from '~/components/ui/BackgroundRays';
import { LoadingOverlay } from '~/components/ui/LoadingOverlay';
import type { RootLoaderData } from '~/lib/.server/classroom/me';
import { requireEditorSession } from '~/lib/.server/classroom/participant-pages';
import { APP_NAME } from '~/lib/classroom/brand';
import { t } from '~/lib/i18n/t';

export const meta: MetaFunction = ({ matches }) => {
  // cmd.diy: own product name in classroom mode.
  const root = matches.find((match) => match?.id === 'root')?.loaderData as RootLoaderData | undefined;

  const product = root?.classroom ? APP_NAME : 'Bolt';

  return [{ title: t('Start a blank app | {product}', { product }, root?.locale) }];
};

// Code-Raum: without a room session the editor redirects to /start (classroom mode only).
export const loader = ({ request, context }: LoaderFunctionArgs) =>
  requireEditorSession(request, context?.cloudflare?.env);

export default function Starter() {
  return (
    <div className="flex flex-col h-full w-full bg-bolt-elements-background-depth-1">
      <BackgroundRays />
      <Header />
      <ClientOnly fallback={<LoadingOverlay message="Loading starter template..." />}>
        {() => <StarterTemplateImport />}
      </ClientOnly>
    </div>
  );
}
