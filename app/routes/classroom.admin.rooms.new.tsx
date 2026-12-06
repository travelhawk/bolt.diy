import { useSearchParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { RoomCreate } from '~/components/classroom/admin/RoomCreate';
import { requireAdminPage } from '~/lib/.server/classroom/admin-pages';
import { t } from '~/lib/i18n';

export const meta: MetaFunction = () => [{ title: t('New room · Code-Raum admin') }];

export const loader = ({ request, context }: LoaderFunctionArgs) => requireAdminPage(request, context?.cloudflare?.env);

export default function AdminNewRoomRoute() {
  const [params] = useSearchParams();
  const from = params.get('from') || undefined;

  return <RoomCreate key={from ?? 'new'} fromId={from} />;
}
