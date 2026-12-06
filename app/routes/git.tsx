import type { LoaderFunctionArgs } from 'react-router';
import type { MetaFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { BaseChat } from '~/components/chat/BaseChat';
import { GitUrlImport } from '~/components/git/GitUrlImport.client';
import { Header } from '~/components/header/Header';
import BackgroundRays from '~/components/ui/BackgroundRays';
import type { RootLoaderData } from '~/lib/.server/classroom/me';
import { requireEditorSession } from '~/lib/.server/classroom/participant-pages';
import { APP_NAME } from '~/lib/classroom/brand';

export const meta: MetaFunction = ({ matches }) => {
  // cmd.diy: own product name in classroom mode.
  const root = matches.find((match) => match?.id === 'root')?.loaderData as RootLoaderData | undefined;

  if (root?.classroom) {
    return [{ title: APP_NAME }];
  }

  return [{ title: 'Bolt' }, { name: 'description', content: 'Talk with Bolt, an AI assistant from StackBlitz' }];
};

export async function loader(args: LoaderFunctionArgs) {
  requireEditorSession(args.request, args.context?.cloudflare?.env); // Code-Raum

  return Response.json({ url: args.params.url });
}

export default function Index() {
  return (
    <div className="flex flex-col h-full w-full bg-bolt-elements-background-depth-1">
      <BackgroundRays />
      <Header />
      <ClientOnly fallback={<BaseChat />}>{() => <GitUrlImport />}</ClientOnly>
    </div>
  );
}
