import { useCallback, useEffect, useRef, useState } from 'react';
import { cardClass, copyText, EmptyBlock, ErrorState, LoadingState } from './AdminUi';
import { adminRequest, errorMessage } from './api';
import { Button } from '~/components/ui/Button';
import { ConfirmationDialog } from '~/components/ui/Dialog';
import type { ShareSummary } from '~/lib/classroom/types';
import { formatDateTime, t, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

/** FR-13: a new share must show up within 10 s without reloading. */
export const GALLERY_POLL_MS = 5000;

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; shares: ShareSummary[]; stale?: string };

export function presentUrl(shareId: string) {
  return `/s/${encodeURIComponent(shareId)}?present=1`;
}

/** Gallery tab: shared projects of a room, refreshed every 5 s while visible. */
export function Gallery({ roomId, pollMs = GALLERY_POLL_MS }: { roomId: string; pollMs?: number }) {
  const tr = useT();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [pendingDelete, setPendingDelete] = useState<ShareSummary>();
  const [deleting, setDeleting] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    inflight.current?.abort();

    const controller = new AbortController();
    inflight.current = controller;

    try {
      const data = await adminRequest<{ shares: ShareSummary[] }>(
        `/api/classroom/admin/rooms/${encodeURIComponent(roomId)}/shares`,
        { signal: controller.signal },
      );
      setState({ status: 'ready', shares: data.shares });
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }

      setState((current) =>
        current.status === 'ready'
          ? { ...current, stale: t('Could not refresh. Next try in a few seconds.') }
          : { status: 'error', message: errorMessage(error) },
      );
    }
  }, [roomId]);

  useEffect(() => {
    void load();

    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void load();
      }
    }, pollMs);

    return () => {
      clearInterval(timer);
      inflight.current?.abort();
    };
  }, [load, pollMs]);

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }

    setDeleting(true);

    try {
      await adminRequest(`/api/classroom/admin/shares/${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' });
      setState((current) =>
        current.status === 'ready'
          ? { ...current, shares: current.shares.filter((share) => share.id !== pendingDelete.id) }
          : current,
      );
      setPendingDelete(undefined);
    } catch (error) {
      setState((current) => (current.status === 'ready' ? { ...current, stale: errorMessage(error) } : current));
      setPendingDelete(undefined);
    } finally {
      setDeleting(false);
    }
  }

  if (state.status === 'loading') {
    return <LoadingState />;
  }

  if (state.status === 'error') {
    return <ErrorState message={state.message} onRetry={() => void load()} />;
  }

  return (
    <div className="flex flex-col gap-3">
      {state.stale && (
        <p role="status" className="text-xs text-yellow-600 dark:text-yellow-400">
          {state.stale}
        </p>
      )}
      {state.shares.length === 0 ? (
        <EmptyBlock icon="i-ph:images" title={tr('No shared projects yet. New ones appear here automatically.')} />
      ) : (
        <ul className="flex flex-col gap-3" aria-label={tr('Shared projects')}>
          {state.shares.map((share) => (
            <li
              key={share.id}
              className={classNames(
                cardClass,
                'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between',
              )}
            >
              <div className="min-w-0">
                <p className="break-words font-medium">{share.title}</p>
                <p className="text-xs text-bolt-elements-textSecondary">
                  {share.authorName} · {formatDateTime(share.createdAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={presentUrl(share.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-bolt-elements-button-primary-background px-3 text-xs font-medium text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover"
                >
                  <span className="i-ph:arrows-out" aria-hidden="true" />
                  {tr('Full screen')}
                </a>
                <Button variant="outline" size="sm" onClick={() => void copyText(share.url)}>
                  <span className="i-ph:link mr-1.5" aria-hidden="true" />
                  {tr('Copy link')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-500 hover:text-red-600"
                  onClick={() => setPendingDelete(share)}
                  aria-label={tr('Delete {title}', { title: share.title })}
                >
                  <span className="i-ph:trash" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmationDialog
        isOpen={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(undefined)}
        title={tr('Delete shared project?')}
        description={tr('“{title}” by {author} will be removed. The link then shows “not found”.', {
          title: pendingDelete?.title ?? '',
          author: pendingDelete?.authorName ?? '',
        })}
        confirmLabel={tr('Delete')}
        cancelLabel={tr('Cancel')}
        variant="destructive"
        isLoading={deleting}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
