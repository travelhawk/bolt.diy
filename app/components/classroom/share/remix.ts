import type { UIMessage } from 'ai';
import type { SharedFiles, SharedProject } from '~/lib/classroom/types';
import { t } from '~/lib/i18n';
import { filesToSnapshotFileMap } from '~/lib/persistence/chat-snapshot';
import { createChatFromMessages, getMessagesByUrlIdRaw, setSnapshot } from '~/lib/persistence/db';
import { createMessage } from '~/lib/persistence/messageMigration';

/*
 * Remix (FR-12): copy a shared project into the viewer's own browser
 * workspace as a new chat with a snapshot. The shared original on the server
 * is never touched. No start action goes into the messages, so the chat
 * restore detects install + start commands from the snapshot files.
 */

export function remixTitle(project: Pick<SharedProject, 'title'>): string {
  return t('Remix of {title}', { title: project.title });
}

/**
 * Create a new chat with a hidden user message, an assistant note and a
 * snapshot of `files`. Returns the new chat's urlId and internal id.
 */
export async function createProjectChat(
  database: IDBDatabase,
  input: { title: string; userText: string; assistantText: string; files: SharedFiles },
): Promise<{ urlId: string; id: string }> {
  const userMessage = createMessage({ role: 'user', text: input.userText, flags: ['hidden'] });
  const assistantMessage = createMessage({ role: 'assistant', text: input.assistantText });

  const urlId = await createChatFromMessages(database, input.title, [userMessage, assistantMessage] as UIMessage[]);
  const chat = await getMessagesByUrlIdRaw(database, urlId);

  if (!chat) {
    throw new Error(t('The copy was created but could not be opened. Please try again.'));
  }

  await setSnapshot(database, chat.id, {
    chatIndex: assistantMessage.id!,
    files: filesToSnapshotFileMap(input.files),
    preserveMessagesOnRestore: true,
  });

  return { urlId, id: chat.id };
}

/** Creates the chat and its snapshot, returns the new chat's urlId. */
export async function remixSharedProject(
  database: IDBDatabase,
  project: Pick<SharedProject, 'title' | 'files' | 'authorName'>,
): Promise<string> {
  const { urlId } = await createProjectChat(database, {
    title: remixTitle(project),
    userText: t('Remix of "{title}"', { title: project.title }),
    assistantText: project.authorName
      ? t('Copied the project "{title}" by {author}. You can now change it.', {
          title: project.title,
          author: project.authorName,
        })
      : t('Copied the project "{title}". You can now change it.', { title: project.title }),
    files: project.files,
  });

  return urlId;
}
