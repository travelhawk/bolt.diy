import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { StarterTemplateImport } from '~/components/chat/StarterTemplateImport.client';
import { Header } from '~/components/header/Header';
import BackgroundRays from '~/components/ui/BackgroundRays';
import { LoadingOverlay } from '~/components/ui/LoadingOverlay';
import { requireEditorSession } from '~/lib/.server/classroom/participant-pages';

export const meta: MetaFunction = () => [{ title: 'Start a blank app | Bolt' }];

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
