import type { LoaderFunctionArgs, MetaFunction, ShouldRevalidateFunction } from 'react-router';
import { ClientOnly } from 'remix-utils/client-only';
import { BaseChat } from '~/components/chat/BaseChat';
import { Chat } from '~/components/chat/Chat.client';
import { Header } from '~/components/header/Header';
import { FirstRunOnboarding } from '~/components/onboarding/FirstRunOnboarding';
import BackgroundRays from '~/components/ui/BackgroundRays';
import type { RootLoaderData } from '~/lib/.server/classroom/me';
import { requireEditorSession } from '~/lib/.server/classroom/participant-pages';
import { APP_NAME } from '~/lib/classroom/brand';
import { t } from '~/lib/i18n/t';

export const meta: MetaFunction = ({ matches }) => {
  // cmd.diy: product name and language follow the root loader (classroom mode, DEFAULT_LOCALE).
  const root = matches.find((match) => match?.id === 'root')?.loaderData as RootLoaderData | undefined;
  const product = root?.classroom ? APP_NAME : 'Bolt';
  const locale = root?.locale;

  return [
    { title: product },
    {
      name: 'description',
      content: t('Build web apps or edit an existing project with {product}.', { product }, locale),
    },
  ];
};

// Code-Raum: without a room session the editor redirects to /start (classroom mode only).
export const loader = ({ request, context }: LoaderFunctionArgs) =>
  requireEditorSession(request, context?.cloudflare?.env);

// The gate runs with the document request; switching chats needs no server round trip.
export const shouldRevalidate: ShouldRevalidateFunction = ({ formMethod, defaultShouldRevalidate }) =>
  formMethod ? defaultShouldRevalidate : false;

/**
 * Landing page component for Bolt
 * Note: Settings functionality should ONLY be accessed through the sidebar menu.
 * Do not add settings button/panel to this landing page as it was intentionally removed
 * to keep the UI clean and consistent with the design system.
 */
export default function Index() {
  return (
    <div className="flex flex-col h-full w-full bg-bolt-elements-background-depth-1">
      <BackgroundRays />
      <Header />
      <ClientOnly fallback={<BaseChat />}>{() => <Chat />}</ClientOnly>
      <FirstRunOnboarding />
    </div>
  );
}
