import { MockLanguageModelV4 } from 'ai/test';
import { PARTICIPANT_COOKIE, PARTICIPANT_SESSION_MS, signPayload } from '~/lib/.server/classroom/auth';
import { createRoom, upsertParticipant, type RoomInput } from '~/lib/.server/classroom/rooms';
import { roomInput } from '~/lib/.server/classroom/test-helpers';

/*
 * Test-only helpers for the AI path. Not imported by application code.
 */

export const MODEL_A = 'anthropic/claude-sonnet-4.5';
export const MODEL_B = 'openai/gpt-5-mini';
export const MODEL_OTHER = 'xai/grok-4';

export function setupRoom(overrides: Partial<RoomInput> = {}) {
  const { room } = createRoom(
    roomInput({
      models: [
        { id: MODEL_A, label: 'Claude', description: 'stark' },
        { id: MODEL_B, label: 'GPT mini', description: 'schnell und günstig' },
      ],
      defaultModel: MODEL_B,
      ...overrides,
    }),
  );

  const anna = upsertParticipant(room.id, 'Anna', 'anna');
  const ben = upsertParticipant(room.id, 'Ben', 'ben');

  return { room, anna, ben };
}

/** `cr_part=<signed>` for a Cookie header. */
export function participantCookie(participantId: string, roomId: string): string {
  const value = signPayload({ v: 1, pid: participantId, rid: roomId, exp: Date.now() + PARTICIPANT_SESSION_MS });
  return `${PARTICIPANT_COOKIE}=${encodeURIComponent(value)}`;
}

export function jsonRequest(url: string, body: unknown, cookie?: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json');

  if (cookie) {
    headers.set('cookie', cookie);
  }

  return new Request(url, { ...init, method: 'POST', headers, body: JSON.stringify(body) });
}

export const usage = (input: number, output: number) => ({
  inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: output, text: output, reasoning: 0 },
});

type Part = Record<string, unknown>;

export function textParts(text: string, finish: { usage?: unknown; providerMetadata?: unknown } = {}): Part[] {
  return [
    { type: 'stream-start', warnings: [] },
    { type: 'text-start', id: 't1' },
    { type: 'text-delta', id: 't1', delta: text },
    { type: 'text-end', id: 't1' },
    {
      type: 'finish',
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: finish.usage ?? usage(100, 20),
      ...(finish.providerMetadata ? { providerMetadata: finish.providerMetadata } : {}),
    },
  ];
}

/** Mock backend model that streams the given parts (or a text answer). */
export function streamingModel(parts: Part[] | (() => Part[]) = textParts('Hallo!'), modelId = MODEL_B) {
  return new MockLanguageModelV4({
    modelId,
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          for (const part of typeof parts === 'function' ? parts() : parts) {
            controller.enqueue(part);
          }

          controller.close();
        },
      }) as any,
    }),
    doGenerate: async () => ({
      content: [{ type: 'text', text: 'Hallo!' }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: usage(50, 10),
      warnings: [],
    }),
  });
}

/** Backend that is down: every call fails like an unreachable gateway. */
export function failingModel(modelId = MODEL_B) {
  const fail = async (): Promise<never> => {
    throw Object.assign(new Error('Gateway request failed: connect ECONNREFUSED'), {
      name: 'GatewayInternalServerError',
      statusCode: 503,
      isRetryable: false,
    });
  };

  return new MockLanguageModelV4({ modelId, doStream: fail, doGenerate: fail });
}
