import { atom } from 'nanostores';

/*
 * Automatic error fix for participants (FR-20): a preview or terminal error
 * sends the fix request on its own after a short countdown. At most two
 * automatic attempts in a row; the person's own message starts the count anew.
 */

export const AUTO_FIX_DELAY_SECONDS = 5;
export const AUTO_FIX_MAX_ATTEMPTS = 2;

/** Automatic fix requests sent since the person's last own message. */
export const autoFixAttemptsStore = atom(0);

export function noteAutoFixSent(): void {
  autoFixAttemptsStore.set(autoFixAttemptsStore.get() + 1);
}

/** The person sent a message: automatic fixes may run again. */
export function resetAutoFixAttempts(): void {
  autoFixAttemptsStore.set(0);
}

export interface AutoFixInput {
  isParticipant: boolean;
  isStreaming: boolean;
  sendBlocked: boolean;
  attempts: number;

  /** This alert was already cancelled or sent. */
  handled: boolean;
}

/** True when the countdown for the current alert should run. */
export function shouldAutoFix(input: AutoFixInput): boolean {
  return (
    input.isParticipant &&
    !input.isStreaming &&
    !input.sendBlocked &&
    !input.handled &&
    input.attempts < AUTO_FIX_MAX_ATTEMPTS
  );
}
