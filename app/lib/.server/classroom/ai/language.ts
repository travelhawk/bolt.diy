import { getAiContext } from './context';

/*
 * Language instruction appended to the system prompt (FR-15). Only inside a
 * classroom AI request; plain bolt.diy prompts stay unchanged.
 */

export const GERMAN_ANSWER_INSTRUCTION =
  'Antworte standardmäßig auf Deutsch (Erklärungen, Zusammenfassungen), außer der Nutzer verlangt ausdrücklich eine andere Sprache. Code, Dateinamen und Befehle bleiben unverändert.';

export const KEEP_LANGUAGE_INSTRUCTION =
  'Write the improved prompt in the same language as the original prompt. Do not translate it.';

export function getClassroomLanguageInstruction(): string | undefined {
  const ctx = getAiContext();

  if (!ctx) {
    return undefined;
  }

  if (ctx.kind === 'enhance') {
    return KEEP_LANGUAGE_INSTRUCTION;
  }

  return ctx.locale === 'de' ? GERMAN_ANSWER_INSTRUCTION : undefined;
}
