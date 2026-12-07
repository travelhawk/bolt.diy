import { useState, type FormEvent } from 'react';
import { cardClass, FieldError, inputClass, primaryButtonClass } from './AdminUi';
import { adminRequest, errorMessage } from './api';
import { Button } from '~/components/ui/Button';
import { Input } from '~/components/ui/Input';
import { Label } from '~/components/ui/Label';
import { APP_NAME } from '~/lib/classroom/brand';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/** /admin/login (FR-03): shared admin password. Wrong password and rate limit show the server's German message. */
export function AdminLogin({ enabled, onSuccess }: { enabled: boolean; onSuccess: () => void }) {
  const tr = useT();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!password) {
      setError(tr('Please enter the admin password.'));
      return;
    }

    setBusy(true);
    setError(undefined);

    try {
      await adminRequest('/api/classroom/admin/login', { method: 'POST', body: { password } });
      onSuccess();
    } catch (requestError) {
      setError(errorMessage(requestError));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full w-full items-center justify-center bg-bolt-elements-background-depth-1 px-4 py-10 text-bolt-elements-textPrimary">
      <div className={classNames(cardClass, 'w-full max-w-sm p-6')}>
        <div className="mb-6 flex items-center gap-2">
          <span className="i-ph:chalkboard-teacher text-2xl text-bolt-elements-textSecondary" aria-hidden="true" />
          <h1 className="text-xl font-semibold">{tr('{app} admin', { app: APP_NAME })}</h1>
        </div>
        {enabled ? (
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <div>
              <Label htmlFor="admin-password">{tr('Admin password')}</Label>
              <Input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'admin-password-error' : undefined}
                className={classNames(inputClass, 'mt-1.5')}
              />
              <FieldError id="admin-password-error" message={error} />
            </div>
            <Button type="submit" disabled={busy} className={primaryButtonClass}>
              {busy && <span className="i-svg-spinners:90-ring-with-bg mr-2" aria-hidden="true" />}
              {tr('Sign in')}
            </Button>
          </form>
        ) : (
          <p role="alert" className="text-sm text-bolt-elements-textSecondary">
            {tr('Admin login is disabled. Set ADMIN_PASSWORD on the server.')}
          </p>
        )}
      </div>
    </div>
  );
}
