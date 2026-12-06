import { useLoaderData, useNavigate, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { AdminLogin } from '~/components/classroom/admin/AdminLogin';
import { adminLoginPage } from '~/lib/.server/classroom/admin-pages';
import { t } from '~/lib/i18n';

export const meta: MetaFunction = () => [{ title: t('Admin sign-in · Code-Raum') }];

export const loader = ({ request, context }: LoaderFunctionArgs) => adminLoginPage(request, context?.cloudflare?.env);

export default function AdminLoginRoute() {
  const { enabled } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  return <AdminLogin enabled={enabled} onSuccess={() => navigate('/admin', { replace: true })} />;
}
