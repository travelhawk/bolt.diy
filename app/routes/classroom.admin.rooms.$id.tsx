import { useParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { RoomDetail } from '~/components/classroom/admin/RoomDetail';
import { requireAdminPage } from '~/lib/.server/classroom/admin-pages';
import { t } from '~/lib/i18n';

export const meta: MetaFunction = () => [{ title: t('Room · Code-Raum admin') }];

export const loader = ({ request, context }: LoaderFunctionArgs) => requireAdminPage(request, context?.cloudflare?.env);

export default function AdminRoomRoute() {
  const { id = '' } = useParams();

  return <RoomDetail key={id} roomId={id} />;
}
