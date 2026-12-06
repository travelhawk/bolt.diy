import { useParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { RoomBeamer } from '~/components/classroom/admin/RoomBeamer';
import { requireAdminPage } from '~/lib/.server/classroom/admin-pages';
import { t } from '~/lib/i18n';

export const meta: MetaFunction = () => [{ title: t('Projector view · Code-Raum') }];

export const loader = ({ request, context }: LoaderFunctionArgs) => requireAdminPage(request, context?.cloudflare?.env);

export default function AdminRoomBeamerRoute() {
  const { id = '' } = useParams();

  return <RoomBeamer key={id} roomId={id} />;
}
