import { CODERAUM_PROVIDER_NAME } from '~/lib/modules/llm/providers/coderaum';
import { MODEL_REGEX, PROVIDER_REGEX } from '~/utils/constants';

/*
 * Rewrite the `[Model: X]` / `[Provider: Y]` prefixes the client puts in front
 * of each user message (DESIGN §4). In classroom mode the provider is always
 * CodeRaum and the model is the validated room model.
 */

type RawMessage = Record<string, unknown>;
type RawPart = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextPart(part: unknown): part is RawPart & { text: string } {
  return isObject(part) && part.type === 'text' && typeof part.text === 'string';
}

export function withRoomPrefix(text: string, model: string): string {
  const stripped = text.replace(MODEL_REGEX, '').replace(PROVIDER_REGEX, '');
  return `[Model: ${model}]\n\n[Provider: ${CODERAUM_PROVIDER_NAME}]\n\n${stripped}`;
}

function firstText(message: RawMessage): string | undefined {
  for (const list of [message.parts, message.content]) {
    if (Array.isArray(list)) {
      const part = list.find(isTextPart);

      if (part) {
        return part.text;
      }
    }
  }

  return typeof message.content === 'string' ? message.content : undefined;
}

/** Model named in the last user message, if any. */
export function getRequestedChatModel(messages: unknown): string | undefined {
  if (!Array.isArray(messages)) {
    return undefined;
  }

  const lastUser = [...messages].reverse().find((message) => isObject(message) && message.role === 'user');
  const text = lastUser ? firstText(lastUser as RawMessage) : undefined;

  return text?.match(MODEL_REGEX)?.[1];
}

function rewriteParts(parts: unknown[], model: string): unknown[] {
  const index = parts.findIndex(isTextPart);

  if (index < 0) {
    return [{ type: 'text', text: withRoomPrefix('', model) }, ...parts];
  }

  return parts.map((part, i) =>
    i === index ? { ...(part as RawPart), text: withRoomPrefix((part as RawPart).text as string, model) } : part,
  );
}

/** Set the room model and the CodeRaum provider on every user message. Other messages are unchanged. */
export function rewriteChatMessages(messages: unknown, model: string): unknown {
  if (!Array.isArray(messages)) {
    return messages;
  }

  return messages.map((message) => {
    if (!isObject(message) || message.role !== 'user') {
      return message;
    }

    if (Array.isArray(message.parts) && message.parts.length > 0) {
      return { ...message, parts: rewriteParts(message.parts, model) };
    }

    if (Array.isArray(message.content)) {
      return { ...message, content: rewriteParts(message.content, model) };
    }

    if (typeof message.content === 'string') {
      return { ...message, content: withRoomPrefix(message.content, model) };
    }

    return { ...message, parts: rewriteParts([], model) };
  });
}

/* ---------- images (FR-17) ---------- */

function isImagePart(part: unknown): boolean {
  if (!isObject(part)) {
    return false;
  }

  if (part.type === 'image') {
    return true;
  }

  if (part.type !== 'file') {
    return false;
  }

  const media = typeof part.mediaType === 'string' ? part.mediaType : part.mimeType;

  if (typeof media === 'string') {
    return media.toLowerCase().startsWith('image/');
  }

  return typeof part.url === 'string' && part.url.toLowerCase().startsWith('data:image/');
}

function isImageAttachment(attachment: unknown): boolean {
  return (
    isObject(attachment) &&
    typeof attachment.contentType === 'string' &&
    attachment.contentType.toLowerCase().startsWith('image/')
  );
}

function messageHasImages(message: RawMessage): boolean {
  return (
    [message.parts, message.content].some((list) => Array.isArray(list) && list.some(isImagePart)) ||
    (Array.isArray(message.experimental_attachments) && message.experimental_attachments.some(isImageAttachment))
  );
}

/** True when the last user message carries an image (file part, image part or legacy attachment). */
export function lastUserMessageHasImages(messages: unknown): boolean {
  if (!Array.isArray(messages)) {
    return false;
  }

  const lastUser = [...messages].reverse().find((message) => isObject(message) && message.role === 'user');

  return lastUser ? messageHasImages(lastUser as RawMessage) : false;
}

/**
 * Drop images from all messages, for a model that cannot read them. Lets a
 * chat go on after switching from an image model to a text-only one.
 */
export function stripImages(messages: unknown): unknown {
  if (!Array.isArray(messages)) {
    return messages;
  }

  return messages.map((message) => {
    if (!isObject(message) || !messageHasImages(message)) {
      return message;
    }

    const next: RawMessage = { ...message };

    for (const key of ['parts', 'content'] as const) {
      const list = next[key];

      if (Array.isArray(list)) {
        next[key] = list.filter((part) => !isImagePart(part));
      }
    }

    if (Array.isArray(next.experimental_attachments)) {
      next.experimental_attachments = next.experimental_attachments.filter(
        (attachment) => !isImageAttachment(attachment),
      );
    }

    return next;
  });
}
