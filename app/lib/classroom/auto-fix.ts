import { atom } from 'nanostores';
import { chatId } from '~/lib/persistence/useChatHistory';
import type { ActionAlert } from '~/types/actions';

/*
 * Automatic error fix for participants (FR-20): a preview or terminal error
 * sends the fix request on its own after a short countdown. At most two
 * automatic attempts in a row; the person's own message starts the count anew.
 */

export const AUTO_FIX_DELAY_SECONDS = 5;
export const AUTO_FIX_MAX_ATTEMPTS = 2;

/** Automatic fix requests sent since the person's last own message, per chat. */
export const autoFixAttemptsStore = atom(0);

/** Errors the person cancelled; they stay cancelled until the person writes again. */
export const cancelledAutoFixesStore = atom<string[]>([]);

/* The count lives in sessionStorage per chat, so a reload grants no extra attempts. */
const ATTEMPTS_KEY_PREFIX = 'cmd.diy.autoFix.attempts.';

function readAttempts(id: string | undefined): number {
  if (!id) {
    return 0;
  }

  try {
    return Number(window.sessionStorage.getItem(ATTEMPTS_KEY_PREFIX + id)) || 0;
  } catch {
    return 0;
  }
}

function setAttempts(attempts: number): void {
  autoFixAttemptsStore.set(attempts);

  const id = chatId.get();

  if (!id) {
    return;
  }

  try {
    if (attempts === 0) {
      window.sessionStorage.removeItem(ATTEMPTS_KEY_PREFIX + id);
    } else {
      window.sessionStorage.setItem(ATTEMPTS_KEY_PREFIX + id, String(attempts));
    }
  } catch {
    // Storage blocked: the count stays in memory.
  }
}

chatId.subscribe((id) => autoFixAttemptsStore.set(readAttempts(id)));

export function noteAutoFixSent(): void {
  setAttempts(autoFixAttemptsStore.get() + 1);
}

/** The person sent a message: automatic fixes may run again. */
export function resetAutoFixAttempts(): void {
  setAttempts(0);
  cancelledAutoFixesStore.set([]);
}

/** Identifies an error by its content: a repeating error makes a new alert object each time. */
export function autoFixKey(alert: ActionAlert): string {
  return [alert.source, alert.description, alert.content].join('\n');
}

export function cancelAutoFix(key: string): void {
  cancelledAutoFixesStore.set([...cancelledAutoFixesStore.get(), key]);
}

export interface AutoFixInput {
  isParticipant: boolean;
  isStreaming: boolean;
  sendBlocked: boolean;
  attempts: number;

  /** Typed text, attachments or a selected element: sending would use them up. */
  hasDraft: boolean;

  /** This error was already cancelled or sent. */
  handled: boolean;
}

/** True when the countdown for the current alert should run. */
export function shouldAutoFix(input: AutoFixInput): boolean {
  return (
    input.isParticipant &&
    !input.isStreaming &&
    !input.sendBlocked &&
    !input.hasDraft &&
    !input.handled &&
    input.attempts < AUTO_FIX_MAX_ATTEMPTS
  );
}
