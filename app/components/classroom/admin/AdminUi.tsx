import type { ReactNode } from 'react';
import { toast } from 'react-toastify';
import { percentOf } from './room-form';
import { Badge } from '~/components/ui/Badge';
import { Button } from '~/components/ui/Button';
import type { RoomStatus } from '~/lib/classroom/types';
import { t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/* Small building blocks shared by the admin screens. */

export const primaryButtonClass =
  'bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover';

export const inputClass =
  'border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary placeholder:text-bolt-elements-textTertiary';

export const cardClass = 'rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2';

export function AdminShell({
  title,
  actions,
  back,
  children,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div className="min-h-full w-full overflow-y-auto bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {back && (
          <a
            href={back.href}
            className="mb-3 inline-flex items-center gap-1 text-sm text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary"
          >
            <span className="i-ph:arrow-left" aria-hidden="true" />
            {back.label}
          </a>
        )}
        {(title || actions) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            {title && <h1 className="min-w-0 break-words text-2xl font-semibold">{title}</h1>}
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const tr = useT();

  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-bolt-elements-textSecondary">
      <span className="i-svg-spinners:90-ring-with-bg text-xl" aria-hidden="true" />
      <span>{label ?? tr('Loading…')}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const tr = useT();

  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-8 text-center"
    >
      <span className="i-ph:warning-circle text-2xl text-bolt-elements-icon-error" aria-hidden="true" />
      <p className="text-sm text-bolt-elements-textPrimary">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {tr('Try again')}
        </Button>
      )}
    </div>
  );
}

export function EmptyBlock({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className={classNames(cardClass, 'flex flex-col items-center gap-3 px-4 py-10 text-center')}>
      <span className={classNames(icon, 'text-3xl text-bolt-elements-textTertiary')} aria-hidden="true" />
      <p className="text-sm text-bolt-elements-textSecondary">{title}</p>
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: RoomStatus }) {
  const tr = useT();

  return status === 'active' ? (
    <Badge variant="success">{tr('Active')}</Badge>
  ) : (
    <Badge variant="secondary" className="border border-bolt-elements-borderColor">
      {tr('Closed')}
    </Badge>
  );
}

/** Spend bar: neutral, yellow from 80 %, red when the limit is reached. */
export function SpendBar({ spent, limit, label }: { spent: number; limit: number; label: string }) {
  const percent = percentOf(spent, limit);
  const color = percent >= 100 ? 'bg-red-500' : percent >= 80 ? 'bg-yellow-500' : 'bg-green-500';

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="h-2 w-full overflow-hidden rounded-full bg-bolt-elements-background-depth-3"
    >
      <div className={classNames('h-full rounded-full transition-all', color)} style={{ width: `${percent}%` }} />
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} role="alert" className="mt-1 text-xs text-red-500">
      {message}
    </p>
  );
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(t('Copied'));
  } catch {
    toast.error(t('Could not copy. Please select the text and copy it by hand.'));
  }
}
