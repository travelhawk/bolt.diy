import { useStore } from '@nanostores/react';
import { useEffect, useRef, useState } from 'react';
import { getSendBlock, useParticipant } from './classroom-chat';
import { AUTO_FIX_DELAY_SECONDS, autoFixAttemptsStore, noteAutoFixSent, shouldAutoFix } from '~/lib/classroom/auto-fix';
import { useT } from '~/lib/i18n';
import { streamingState } from '~/lib/stores/streaming';

export interface AutoFix {
  /** Seconds until the fix request goes out, or null when no countdown runs. */
  secondsLeft: number | null;
  cancel: () => void;
}

/**
 * Countdown for the automatic fix of `alert` (FR-20). Calls `send` once when
 * it ends. Runs only for participants while the AI is idle, the budget allows
 * sending and fewer than two automatic attempts were made in a row.
 */
export function useAutoFix(alert: object, send: () => void): AutoFix {
  const participant = useParticipant();
  const isStreaming = useStore(streamingState);
  const attempts = useStore(autoFixAttemptsStore);
  const [handledAlert, setHandledAlert] = useState<object | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_FIX_DELAY_SECONDS);
  const sendRef = useRef(send);
  sendRef.current = send;

  const active = shouldAutoFix({
    isParticipant: participant !== null,
    isStreaming,
    sendBlocked: getSendBlock(participant) !== null,
    attempts,
    handled: handledAlert === alert,
  });

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    let left = AUTO_FIX_DELAY_SECONDS;
    setSecondsLeft(left);

    const timer = setInterval(() => {
      left -= 1;

      if (left > 0) {
        setSecondsLeft(left);
        return;
      }

      clearInterval(timer);
      setHandledAlert(alert);
      noteAutoFixSent();
      sendRef.current();
    }, 1_000);

    return () => {
      clearInterval(timer);
      setSecondsLeft(AUTO_FIX_DELAY_SECONDS);
    };
  }, [active, alert]);

  return {
    secondsLeft: active ? secondsLeft : null,
    cancel: () => setHandledAlert(alert),
  };
}

/** Countdown line with "Cancel", shown instead of the alert buttons. */
export function AutoFixCountdown({ autoFix }: { autoFix: AutoFix }) {
  const t = useT();

  return (
    <div className="flex items-center gap-2 text-sm text-bolt-elements-textSecondary">
      <span>{t('Fixing automatically in {seconds} s.', { seconds: autoFix.secondsLeft ?? 0 })}</span>
      <button
        type="button"
        onClick={autoFix.cancel}
        className="px-2 py-1.5 rounded-md text-sm font-medium bg-bolt-elements-button-secondary-background hover:bg-bolt-elements-button-secondary-backgroundHover text-bolt-elements-button-secondary-text"
      >
        {t('Cancel')}
      </button>
    </div>
  );
}
