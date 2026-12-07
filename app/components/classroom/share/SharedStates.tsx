import type { ReactNode } from 'react';
import { useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

const ICONS = {
  loading: 'i-svg-spinners:90-ring-with-bg text-bolt-elements-loader-progress',
  error: 'i-ph:warning-circle text-red-500',
  info: 'i-ph:info text-bolt-elements-textTertiary',
  empty: 'i-ph:magnifying-glass text-bolt-elements-textTertiary',
} as const;

export interface SharedStatusProps {
  icon: keyof typeof ICONS;
  title: string;
  message?: string;
  compact?: boolean;
  children?: ReactNode;
}

/** Centered status block for loading, empty and error states of the shared view. */
export function SharedStatus({ icon, title, message, compact = false, children }: SharedStatusProps) {
  return (
    <div
      role={icon === 'error' ? 'alert' : 'status'}
      className={classNames(
        'flex flex-col items-center justify-center gap-3 text-center px-6 w-full bg-bolt-elements-background-depth-1 text-bolt-elements-textPrimary',
        compact ? 'h-full py-8' : 'min-h-full py-16',
      )}
    >
      <span className={classNames('text-3xl', ICONS[icon])} aria-hidden="true" />
      <p className="text-base font-medium max-w-md">{title}</p>
      {message && <p className="text-sm text-bolt-elements-textSecondary max-w-md">{message}</p>}
      {children}
    </div>
  );
}

/** 404 page for deleted or unknown share links. */
export function SharedNotFound() {
  const t = useT();

  return (
    <SharedStatus
      icon="empty"
      title={t('Shared project not found.')}
      message={t('The link is wrong or the project was deleted. Ask for a new link.')}
    >
      <a
        href="/"
        className="text-sm text-bolt-elements-textSecondary underline-offset-4 hover:underline hover:text-bolt-elements-textPrimary"
      >
        {t('To the start page')}
      </a>
    </SharedStatus>
  );
}
