import { deChat } from './de/chat';
import { deClassroom } from './de/classroom';
import { deShell } from './de/shell';
import { deWorkbench } from './de/workbench';

/*
 * German translations. Key = exact English source text passed to `t()`.
 * Missing keys fall back to English. Each area has its own file under ./de/.
 * Later spreads win when two areas define the same key.
 */
export const de: Record<string, string> = {
  ...deShell,
  ...deWorkbench,
  ...deChat,
  ...deClassroom,
};
