import { useState, type CSSProperties, type FormEvent } from 'react';
import { QRCode } from 'react-qrcode-logo';
import { toast } from 'react-toastify';
import { cardClass, copyText, FieldError, inputClass, primaryButtonClass } from './AdminUi';
import { adminRequest, errorMessage } from './api';
import { Button } from '~/components/ui/Button';
import { ConfirmationDialog } from '~/components/ui/Dialog';
import { Input } from '~/components/ui/Input';
import { Label } from '~/components/ui/Label';
import type { AdminRoom } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/** QR code for the join link (FR-06). Rendered large and scaled down with CSS so it stays sharp. */
export function RoomQr({ value, style, className }: { value: string; style?: CSSProperties; className?: string }) {
  return (
    <div className={classNames('inline-block rounded-lg bg-white p-2', className)}>
      <QRCode
        value={value}
        size={600}
        quietZone={8}
        ecLevel="M"
        bgColor="#ffffff"
        fgColor="#000000"
        style={{ display: 'block', width: '100%', height: 'auto', ...style }}
      />
    </div>
  );
}

/** Access tab: QR code, copyable link and password, change or regenerate the password. */
export function RoomAccess({ room, onPassword }: { room: AdminRoom; onPassword: (password: string) => void }) {
  const tr = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  async function savePassword(password?: string) {
    setBusy(true);
    setError(undefined);

    try {
      const data = await adminRequest<{ password: string }>(
        `/api/classroom/admin/rooms/${encodeURIComponent(room.id)}/password`,
        { method: 'POST', body: password === undefined ? {} : { password } },
      );
      onPassword(data.password);
      setEditing(false);
      setDraft('');
      setConfirmRegenerate(false);
      toast.success(t('Password changed'));
    } catch (requestError) {
      setError(errorMessage(requestError));
      setConfirmRegenerate(false);
    } finally {
      setBusy(false);
    }
  }

  function submitOwn(event: FormEvent) {
    event.preventDefault();

    const value = draft.trim();

    if (value.length < 4 || value.length > 64) {
      setError(t('The password must have 4 to 64 characters.'));
      return;
    }

    void savePassword(value);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,260px)_1fr]">
      <div className="mx-auto w-full max-w-[260px]">
        <RoomQr value={room.joinUrl} className="w-full" />
        <p className="mt-2 text-center text-xs text-bolt-elements-textSecondary">{tr('Scan to join')}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className={classNames(cardClass, 'p-4')}>
          <p className="mb-1 text-xs font-medium text-bolt-elements-textSecondary">{tr('Join link')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={room.joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 break-all font-mono text-sm text-bolt-elements-textPrimary underline-offset-2 hover:underline"
            >
              {room.joinUrl}
            </a>
            <Button variant="outline" size="sm" onClick={() => void copyText(room.joinUrl)}>
              <span className="i-ph:copy mr-1.5" aria-hidden="true" />
              {tr('Copy')}
            </Button>
          </div>
        </div>

        <div className={classNames(cardClass, 'p-4')}>
          <p className="mb-1 text-xs font-medium text-bolt-elements-textSecondary">{tr('Password')}</p>
          {room.password ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all font-mono text-lg" data-testid="room-password">
                {room.password}
              </span>
              <Button variant="outline" size="sm" onClick={() => void copyText(room.password ?? '')}>
                <span className="i-ph:copy mr-1.5" aria-hidden="true" />
                {tr('Copy')}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-bolt-elements-textSecondary">
              {tr('The password cannot be shown. Generate a new one.')}
            </p>
          )}

          {editing ? (
            <form onSubmit={submitOwn} noValidate className="mt-3 flex flex-col gap-2">
              <Label htmlFor="room-new-password">{tr('New password')}</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="room-new-password"
                  value={draft}
                  maxLength={64}
                  autoComplete="off"
                  autoFocus
                  onChange={(event) => setDraft(event.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'room-new-password-error' : undefined}
                  className={classNames(inputClass, 'h-9 min-w-0 flex-1')}
                />
                <Button type="submit" size="sm" disabled={busy} className={classNames(primaryButtonClass, 'h-9')}>
                  {tr('Save')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => {
                    setEditing(false);
                    setError(undefined);
                  }}
                >
                  {tr('Cancel')}
                </Button>
              </div>
              <FieldError id="room-new-password-error" message={error} />
            </form>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                <span className="i-ph:pencil-simple mr-1.5" aria-hidden="true" />
                {tr('Change')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirmRegenerate(true)} disabled={busy}>
                <span className="i-ph:arrows-clockwise mr-1.5" aria-hidden="true" />
                {tr('Generate new')}
              </Button>
              {error && <FieldError id="room-password-error" message={error} />}
            </div>
          )}
        </div>
      </div>

      <ConfirmationDialog
        isOpen={confirmRegenerate}
        onClose={() => setConfirmRegenerate(false)}
        title={tr('Generate a new password?')}
        description={tr('The old password no longer works for new joins. People already in the room stay in.')}
        confirmLabel={tr('Generate new')}
        cancelLabel={tr('Cancel')}
        isLoading={busy}
        onConfirm={() => void savePassword()}
      />
    </div>
  );
}
