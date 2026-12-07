import { describe, expect, it } from 'vitest';
import {
  getRequestedChatModel,
  lastUserMessageHasImages,
  rewriteChatMessages,
  stripImages,
  withRoomPrefix,
} from './messages';
import { extractPropertiesFromMessage } from '~/lib/.server/llm/utils';

const MODEL = 'anthropic/claude-sonnet-4.5';

describe('classroom message rewriting', () => {
  it('replaces model and provider prefixes and keeps the user text', () => {
    const text = withRoomPrefix('[Model: gpt-4o]\n\n[Provider: OpenAI]\n\nBau eine Seite', MODEL);

    expect(text).toBe(`[Model: ${MODEL}]\n\n[Provider: CodeRaum]\n\nBau eine Seite`);
    expect(extractPropertiesFromMessage({ role: 'user', content: text } as any)).toMatchObject({
      model: MODEL,
      provider: 'CodeRaum',
      content: 'Bau eine Seite',
    });
  });

  it('reads the requested model from the last user message', () => {
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: '[Model: old]\n\n[Provider: X]\n\nHi' }] },
      { role: 'assistant', parts: [{ type: 'text', text: '[Model: fake]\n\nok' }] },
      {
        role: 'user',
        parts: [
          { type: 'file', url: 'data:' },
          { type: 'text', text: '[Model: new]\n\n[Provider: Y]\n\nmehr' },
        ],
      },
    ];

    expect(getRequestedChatModel(messages)).toBe('new');
    expect(getRequestedChatModel([{ role: 'user', content: 'ohne Präfix' }])).toBeUndefined();
    expect(getRequestedChatModel('nope')).toBeUndefined();
  });

  it('rewrites every user message in every message shape and leaves other roles alone', () => {
    const assistant = { role: 'assistant', parts: [{ type: 'text', text: '[Provider: OpenAI]\n\nAntwort' }] };

    const rewritten = rewriteChatMessages(
      [
        { role: 'user', parts: [{ type: 'text', text: '[Model: a]\n\n[Provider: OpenAI]\n\neins' }] },
        assistant,
        { role: 'user', content: '[Model: b]\n\n[Provider: Ollama]\n\nzwei' },
        { role: 'user', content: [{ type: 'text', text: 'drei' }] },
        { role: 'user', parts: [{ type: 'file', url: 'data:image/png;base64,AA' }] },
      ],
      MODEL,
    ) as any[];

    for (const message of rewritten.filter((entry) => entry.role === 'user')) {
      expect(extractPropertiesFromMessage(message)).toMatchObject({ model: MODEL, provider: 'CodeRaum' });
    }

    expect(rewritten[1]).toBe(assistant);
    expect(rewritten[4].parts[1]).toEqual({ type: 'file', url: 'data:image/png;base64,AA' });
  });

  it('finds images in the last user message in every shape (FR-17)', () => {
    const image = { type: 'file', mediaType: 'image/png', url: 'data:image/png;base64,AA' };
    const pdf = { type: 'file', mediaType: 'application/pdf', url: 'data:application/pdf;base64,AA' };

    expect(lastUserMessageHasImages([{ role: 'user', parts: [{ type: 'text', text: 'x' }, image] }])).toBe(true);
    expect(
      lastUserMessageHasImages([{ role: 'user', parts: [{ type: 'file', url: 'data:image/webp;base64,A' }] }]),
    ).toBe(true);
    expect(lastUserMessageHasImages([{ role: 'user', content: [{ type: 'image', image: 'AA' }] }])).toBe(true);
    expect(
      lastUserMessageHasImages([
        { role: 'user', content: 'x', experimental_attachments: [{ contentType: 'image/jpeg', url: 'data:' }] },
      ]),
    ).toBe(true);
    expect(lastUserMessageHasImages([{ role: 'user', parts: [pdf] }])).toBe(false);
    expect(
      lastUserMessageHasImages([
        { role: 'user', parts: [image] },
        { role: 'user', parts: [{ type: 'text', text: 'ohne Bild' }] },
      ]),
    ).toBe(false);
    expect(lastUserMessageHasImages('nope')).toBe(false);
  });

  it('drops images from all messages and keeps everything else', () => {
    const text = { type: 'text', text: 'Bau das nach' };
    const image = { type: 'file', mediaType: 'image/png', url: 'data:image/png;base64,AA' };
    const pdf = { type: 'file', mediaType: 'application/pdf', url: 'data:application/pdf;base64,AA' };
    const plain = { role: 'assistant', parts: [{ type: 'text', text: 'ok' }] };

    const stripped = stripImages([
      { role: 'user', parts: [text, image, pdf] },
      plain,
      { role: 'user', content: 'x', experimental_attachments: [{ contentType: 'image/png', url: 'data:' }] },
    ]) as any[];

    expect(stripped[0].parts).toEqual([text, pdf]);
    expect(stripped[1]).toBe(plain);
    expect(stripped[2].experimental_attachments).toEqual([]);
  });
});
