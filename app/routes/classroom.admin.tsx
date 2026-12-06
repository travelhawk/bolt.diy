import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { AdminOverview } from '~/components/classroom/admin/AdminOverview';
import { requireAdminPage } from '~/lib/.server/classroom/admin-pages';
import { t } from '~/lib/i18n';

export const meta: MetaFunction = () => [{ title: t('Rooms · Code-Raum admin') }];

export const loader = ({ request, context }: LoaderFunctionArgs) => requireAdminPage(request, context?.cloudflare?.env);

export default function AdminRoute() {
  return <AdminOverview />;
}
