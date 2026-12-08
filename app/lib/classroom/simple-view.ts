import { atom, computed } from 'nanostores';
import { isParticipantStore } from './store';

/*
 * Simple view for participants (FR-18): chat and preview only. Code editor,
 * diff and terminal stay hidden until the participant clicks "Show code".
 * The choice is kept in this browser. Outside participant mode nothing changes.
 */

export const SHOW_CODE_STORAGE_KEY = 'cmd.diy.view.showCode';

function readShowCode(): boolean {
  try {
    return globalThis.localStorage?.getItem(SHOW_CODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** True once the participant chose the full view with code. */
export const showCodeStore = atom<boolean>(readShowCode());

/** True while the workbench shows only the preview. */
export const simpleViewStore = computed(
  [isParticipantStore, showCodeStore],
  (isParticipant, showCode) => isParticipant && !showCode,
);

export function isSimpleView(): boolean {
  return simpleViewStore.get();
}

export function setShowCode(show: boolean): void {
  showCodeStore.set(show);

  try {
    globalThis.localStorage?.setItem(SHOW_CODE_STORAGE_KEY, show ? '1' : '0');
  } catch {
    // Private mode or full storage: the choice holds until reload.
  }
}
