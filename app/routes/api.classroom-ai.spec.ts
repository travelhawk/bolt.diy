import { MockLanguageModelV4 } from 'ai/test';
import { RouterContextProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chat from './api.chat';
import * as checkEnvKey from './api.check-env-key';
import * as configuredProviders from './api.configured-providers';
import * as enhancer from './api.enhancer';
import * as exportApiKeys from './api.export-api-keys';
import * as llmcall from './api.llmcall';
import * as models from './api.models';
import { GERMAN_ANSWER_INSTRUCTION, KEEP_LANGUAGE_INSTRUCTION } from '~/lib/.server/classroom/ai/language';
import {
  failingModel,
  jsonRequest,
  MODEL_A,
  MODEL_B,
  MODEL_OTHER,
  participantCookie,
  setupRoom,
  streamingModel,
  textParts,
  usage,
} from '~/lib/.server/classroom/ai/test-helpers';
import { recordUsage } from '~/lib/.server/classroom/budget';
import { getDb } from '~/lib/.server/classroom/db';
import { closeRoom } from '~/lib/.server/classroom/rooms';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

/*
 * Wiring of the upstream AI routes in classroom mode: the gate, model and
 * provider rewriting, cookie keys ignored, metering, German errors and that
 * no secret ever reaches a response.
 */

const { createBackendModel } = vi.hoisted(() => ({ createBackendModel: vi.fn() }));

vi.mock('~/lib/.server/classroom/ai/backend', () => ({ createBackendModel }));

const GATEWAY_KEY = 'vck_gateway-SECRET-0001';
const OPENROUTER_KEY = 'sk-or-SECRET-0002';
const COOKIE_KEY = 'sk-cookie-SECRET-0003';

const SECRETS = [GATEWAY_KEY, OPENROUTER_KEY, COOKIE_KEY];

const providerCookies = [
  `apiKeys=${encodeURIComponent(JSON.stringify({ OpenAI: COOKIE_KEY, OpenRouter: COOKIE_KEY, CodeRaum: COOKIE_KEY }))}`,
  `providers=${encodeURIComponent(JSON.stringify({ Ollama: { enabled: true, baseUrl: 'http://evil.example' } }))}`,
].join('; ');

const responses: string[] = [];

function context() {
  return Object.assign(new RouterContextProvider(), { clientAddress: '127.0.0.1', cloudflare: {} });
}

async function capture(response: Response): Promise<{ status: number; text: string }> {
  const text = await response.text();
  responses.push(JSON.stringify([...response.headers]), text);

  return { status: response.status, text };
}

function chatBody(text: string, extra: Record<string, unknown> = {}) {
  return {
    messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text }] }],
    chatMode: 'discuss',
    apiKeys: { OpenAI: COOKIE_KEY },
    ...extra,
  };
}

async function postChat(body: unknown, cookie: string) {
  return capture(
    await chat.action({
      request: jsonRequest('http://localhost/api/chat', body, cookie),
      context: context(),
      params: {},
    } as any),
  );
}

async function postEnhancer(body: unknown, cookie: string) {
  return capture(
    await enhancer.action({
      request: jsonRequest('http://localhost/api/enhancer', body, cookie),
      context: context(),
      params: {},
    } as any),
  );
}

async function postLlmCall(body: unknown, cookie: string) {
  return capture(
    await llmcall.action({
      request: jsonRequest('http://localhost/api/llmcall', body, cookie),
      context: context(),
      params: {},
    } as any),
  );
}

async function getRoute(module: { loader: (args: any) => unknown }, url: string, cookie: string, params = {}) {
  const request = new Request(url, { headers: { cookie } });
  return capture((await module.loader({ request, context: context(), params })) as Response);
}

const usageRows = () =>
  getDb().prepare('SELECT participant_id, model, kind, status, cost_source FROM usage ORDER BY id').all() as Array<
    Record<string, unknown>
  >;

/** Each backend call gets a fresh mock so doStreamCalls can be inspected per test. */
let backend: MockLanguageModelV4;

function useBackend(model: MockLanguageModelV4) {
  backend = model;
  createBackendModel.mockImplementation(() => backend);
}

function systemPromptOf(model: MockLanguageModelV4, call = 0): string {
  const prompt = model.doStreamCalls[call]?.prompt ?? [];
  return prompt
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
}

describe('classroom AI routes', () => {
  useClassroomTestEnv({
    AI_GATEWAY_API_KEY: GATEWAY_KEY,
    OPEN_ROUTER_API_KEY: OPENROUTER_KEY,
    MONTHLY_BUDGET_USD: '10',
  });

  const fetchSpy = vi.fn<typeof fetch>(async () => new Response('unexpected network call', { status: 599 }));

  beforeEach(() => {
    createBackendModel.mockReset();
    fetchSpy.mockClear();
    vi.stubGlobal('fetch', fetchSpy);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('/api/chat', () => {
    it('streams from the room model through CodeRaum, ignoring the requested provider and cookie keys', async () => {
      useBackend(streamingModel(textParts('Hallo aus dem Raum', { providerMetadata: { gateway: { cost: 0.01 } } })));

      const { room, anna } = setupRoom();
      const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

      const { status, text } = await postChat(
        chatBody(`[Model: ${MODEL_A}]\n\n[Provider: OpenAI]\n\nBau eine Seite`),
        cookie,
      );

      expect(status).toBe(200);
      expect(text).toContain('Hallo aus dem Raum');
      expect(createBackendModel).toHaveBeenCalledWith(expect.objectContaining({ aiProvider: 'gateway' }), MODEL_A);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(systemPromptOf(backend)).toContain(GERMAN_ANSWER_INSTRUCTION);
      expect(backend.doStreamCalls[0].abortSignal).toBeDefined();
      expect(usageRows()).toEqual([
        { participant_id: anna.id, model: MODEL_A, kind: 'chat', status: 'ok', cost_source: 'gateway' },
      ]);
    });

    it('works in build mode with the full system prompt', async () => {
      useBackend(streamingModel(textParts('Ich baue die Seite.', { providerMetadata: { gateway: { cost: 0.02 } } })));

      const { room, anna } = setupRoom();

      const { status, text } = await postChat(
        chatBody(
          `[Model: ${MODEL_A}]

[Provider: Anthropic]

Bau eine Todo-App`,
          { chatMode: 'build' },
        ),
        participantCookie(anna.id, room.id),
      );

      expect(status).toBe(200);
      expect(text).toContain('Ich baue die Seite.');
      expect(systemPromptOf(backend)).toContain(GERMAN_ANSWER_INSTRUCTION);
      expect(usageRows()).toEqual([expect.objectContaining({ status: 'ok', cost_source: 'gateway' })]);
    });

    it('uses the room default model when the message names none', async () => {
      useBackend(streamingModel());

      const { room, anna } = setupRoom();

      const { status } = await postChat(chatBody('Hallo'), participantCookie(anna.id, room.id));

      expect(status).toBe(200);
      expect(createBackendModel).toHaveBeenCalledWith(expect.anything(), MODEL_B);
    });

    it('continues a response cut at the length limit within the same room context', async () => {
      let call = 0;
      useBackend(
        streamingModel(() =>
          call++ === 0
            ? [
                { type: 'stream-start', warnings: [] },
                { type: 'text-start', id: 't' },
                { type: 'text-delta', id: 't', delta: 'Teil eins. ' },
                { type: 'text-end', id: 't' },
                { type: 'finish', finishReason: { unified: 'length', raw: 'length' }, usage: usage(10, 5) },
              ]
            : textParts('Teil zwei.'),
        ),
      );

      const { room, anna } = setupRoom();

      const { text } = await postChat(
        chatBody(`[Model: ${MODEL_A}]\n\n[Provider: OpenAI]\n\nLang`),
        participantCookie(anna.id, room.id),
      );

      expect(text).toContain('Teil zwei.');
      expect(text).not.toContain('"errorText"');
      expect(usageRows()).toHaveLength(2);
    });

    it.each([
      ['no session', () => '', 401, 'no_session'],
      ['wrong model', (cookie: string) => cookie, 403, 'model_not_allowed'],
    ])('rejects %s with a German JSON error before any model call', async (_name, cookieFor, status, code) => {
      useBackend(streamingModel());

      const { room, anna } = setupRoom();

      const result = await postChat(
        chatBody(`[Model: ${MODEL_OTHER}]\n\n[Provider: OpenRouter]\n\nHi`),
        cookieFor(participantCookie(anna.id, room.id)),
      );

      expect(result.status).toBe(status);
      expect(JSON.parse(result.text)).toMatchObject({ error: true, code, statusCode: status });
      expect(createBackendModel).not.toHaveBeenCalled();
    });

    it('rejects requests in a closed room and with a used-up budget', async () => {
      useBackend(streamingModel());

      const closed = setupRoom();
      closeRoom(closed.room.id);

      const closedResult = await postChat(chatBody('Hi'), participantCookie(closed.anna.id, closed.room.id));
      expect(closedResult.status).toBe(403);
      expect(JSON.parse(closedResult.text).code).toBe('room_closed');

      const open = setupRoom({ budgetTotalUsd: 5, budgetPersonUsd: 1 });
      recordUsage({
        roomId: open.room.id,
        participantId: open.anna.id,
        model: MODEL_A,
        kind: 'chat',
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 1,
        costSource: 'gateway',
        status: 'ok',
      });

      const budgetResult = await postChat(chatBody('Hi'), participantCookie(open.anna.id, open.room.id));
      expect(budgetResult.status).toBe(402);
      expect(JSON.parse(budgetResult.text)).toMatchObject({
        code: 'budget_person',
        message: 'Dein Budget ist aufgebraucht.',
      });

      const benResult = await postChat(chatBody('Hi'), participantCookie(open.ben.id, open.room.id));
      expect(benResult.status).toBe(200);
      expect(createBackendModel).toHaveBeenCalledTimes(1);
    });

    it('reports an unreachable gateway as a German ai_unavailable error and charges nothing', async () => {
      useBackend(failingModel());

      const { room, anna } = setupRoom();

      const { status, text } = await postChat(chatBody('Hi'), participantCookie(anna.id, room.id));

      expect(status).toBe(200);

      const errorChunk = text
        .split('\n')
        .filter((line) => line.startsWith('data: {'))
        .map((line) => JSON.parse(line.slice(6)))
        .find((chunk) => chunk.type === 'error');

      expect(JSON.parse(errorChunk.errorText)).toEqual({
        error: true,
        code: 'ai_unavailable',
        message: 'Die KI ist gerade nicht erreichbar. Bitte versuch es gleich noch einmal.',
        statusCode: 503,
      });
      expect(usageRows()).toEqual([]);
    });

    describe('task images (FR-17)', () => {
      const imageModels = (supportsA: boolean | undefined) => ({
        models: [
          { id: MODEL_A, label: 'Claude', description: 'stark', supportsImages: supportsA },
          { id: MODEL_B, label: 'GPT mini', description: 'schnell und günstig', supportsImages: false },
        ],
        defaultModel: MODEL_A,
      });

      /** A data URL of `bytes` bytes that starts with a PNG signature. */
      function pngDataUrl(bytes: number) {
        const data = Buffer.alloc(bytes);
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);

        return `data:image/png;base64,${data.toString('base64')}`;
      }

      function imageChat(model: string, images: string[]) {
        return chatBody(
          `[Model: ${model}]

[Provider: CodeRaum]

Bau das nach`,
          {
            messages: [
              {
                id: 'm1',
                role: 'user',
                parts: [
                  {
                    type: 'text',
                    text: `[Model: ${model}]

[Provider: CodeRaum]

Bau das nach`,
                  },
                  ...images.map((url, index) => ({
                    type: 'file',
                    mediaType: 'image/png',
                    filename: `${index}.png`,
                    url,
                  })),
                ],
              },
            ],
          },
        );
      }

      it('passes three 3 MB images to a model that reads images', async () => {
        useBackend(streamingModel(textParts('Ich sehe das Bild.', { providerMetadata: { gateway: { cost: 0.02 } } })));

        const { room, anna } = setupRoom(imageModels(true));
        const big = pngDataUrl(3 * 1024 * 1024);
        const body = imageChat(MODEL_A, [big, big, big]);

        expect(JSON.stringify(body).length).toBeGreaterThan(12 * 1024 * 1024);

        const { status, text } = await postChat(body, participantCookie(anna.id, room.id));

        expect(status).toBe(200);
        expect(text).toContain('Ich sehe das Bild.');

        const user = backend.doStreamCalls[0].prompt.find((message) => message.role === 'user');

        const files = (user?.content as Array<{ type: string; mediaType?: string }>).filter(
          (part) => part.type === 'file',
        );

        expect(files).toHaveLength(3);
        expect(files.every((part) => part.mediaType === 'image/png')).toBe(true);
      });

      it('lets images through when image support is unknown', async () => {
        useBackend(streamingModel());

        const { room, anna } = setupRoom(imageModels(undefined));
        const { status } = await postChat(imageChat(MODEL_A, [pngDataUrl(64)]), participantCookie(anna.id, room.id));

        expect(status).toBe(200);
        expect(createBackendModel).toHaveBeenCalledTimes(1);
      });

      it('rejects images for a text-only model in German, without calling the backend', async () => {
        useBackend(streamingModel());

        const { room, anna } = setupRoom(imageModels(true));

        const { status, text } = await postChat(
          imageChat(MODEL_B, [pngDataUrl(64)]),
          participantCookie(anna.id, room.id),
        );

        expect(status).toBe(400);
        expect(JSON.parse(text)).toMatchObject({
          code: 'model_no_images',
          message:
            'Dieses Modell kann keine Bilder lesen. Bitte wähl ein Modell, das Bilder liest, oder entferne die Bilder.',
        });
        expect(createBackendModel).not.toHaveBeenCalled();
        expect(usageRows()).toEqual([]);
      });

      it('drops images of earlier turns for a text-only model so the chat goes on', async () => {
        useBackend(streamingModel());

        const { room, anna } = setupRoom(imageModels(true));
        const earlier = imageChat(MODEL_A, [pngDataUrl(64)]).messages[0];

        const body = chatBody(
          `[Model: ${MODEL_B}]

[Provider: CodeRaum]

Nur Text`,
          {
            messages: [
              earlier,
              { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'ok' }] },
              {
                id: 'm2',
                role: 'user',
                parts: [
                  {
                    type: 'text',
                    text: `[Model: ${MODEL_B}]

[Provider: CodeRaum]

Nur Text`,
                  },
                ],
              },
            ],
          },
        );

        const { status } = await postChat(body, participantCookie(anna.id, room.id));

        expect(status).toBe(200);

        const prompt = JSON.stringify(backend.doStreamCalls[0].prompt);
        expect(prompt).not.toContain('image/png');
      });
    });
  });

  describe('/api/enhancer', () => {
    it('enhances with the room model, keeps the user language and passes the abort signal', async () => {
      useBackend(streamingModel(textParts('Besserer Prompt')));

      const { room, anna } = setupRoom();
      const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

      const { status, text } = await postEnhancer(
        { message: 'mach eine seite', model: MODEL_A, provider: { name: 'OpenAI' }, apiKeys: { OpenAI: COOKIE_KEY } },
        cookie,
      );

      expect(status).toBe(200);
      expect(text).toBe('Besserer Prompt');
      expect(createBackendModel).toHaveBeenCalledWith(expect.anything(), MODEL_A);
      expect(systemPromptOf(backend)).toContain(KEEP_LANGUAGE_INSTRUCTION);
      expect(backend.doStreamCalls[0].abortSignal).toBeDefined();
      expect(usageRows()).toEqual([expect.objectContaining({ kind: 'enhance', status: 'ok' })]);
    });

    it('answers 503 ai_unavailable when the gateway is down, without charging', async () => {
      useBackend(failingModel());

      const { room, anna } = setupRoom();

      const { status, text } = await postEnhancer(
        { message: 'x', model: MODEL_A, provider: { name: 'CodeRaum' } },
        participantCookie(anna.id, room.id),
      );

      expect(status).toBe(503);
      expect(JSON.parse(text)).toMatchObject({ code: 'ai_unavailable' });
      expect(usageRows()).toEqual([]);
    });

    it('rejects a model outside the room', async () => {
      useBackend(streamingModel());

      const { room, anna } = setupRoom();

      const { status, text } = await postEnhancer(
        { message: 'x', model: MODEL_OTHER, provider: { name: 'CodeRaum' } },
        participantCookie(anna.id, room.id),
      );

      expect(status).toBe(403);
      expect(JSON.parse(text).code).toBe('model_not_allowed');
    });
  });

  describe('/api/llmcall', () => {
    it('serves stream and generate mode from the room model only', async () => {
      useBackend(streamingModel(textParts('Antwort')));

      const { room, anna } = setupRoom();
      const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

      const streamed = await postLlmCall(
        { message: 'Hi', model: MODEL_A, provider: { name: 'OpenAI' }, streamOutput: true },
        cookie,
      );
      expect(streamed).toMatchObject({ status: 200, text: 'Antwort' });

      const generated = await postLlmCall({ message: 'Hi', model: MODEL_B, provider: { name: 'Anthropic' } }, cookie);
      expect(generated.status).toBe(200);
      expect(JSON.parse(generated.text).text).toBe('Hallo!');
      expect(backend.doGenerateCalls[0].abortSignal).toBeDefined();

      expect(createBackendModel.mock.calls.map(([, model]) => model)).toEqual([MODEL_A, MODEL_B]);
      expect(usageRows().map((row) => [row.kind, row.status])).toEqual([
        ['llmcall', 'ok'],
        ['llmcall', 'ok'],
      ]);

      // No cost reported: only the server-side price list of the configured gateway may be fetched.
      expect(fetchSpy.mock.calls.map(([url]) => new URL(String(url)).host)).toEqual(
        fetchSpy.mock.calls.map(() => 'ai-gateway.vercel.sh'),
      );
    });

    it('maps a gateway failure in generate mode to 503 ai_unavailable', async () => {
      useBackend(failingModel());

      const { room, anna } = setupRoom();

      const { status, text } = await postLlmCall(
        { message: 'Hi', model: MODEL_A, provider: { name: 'CodeRaum' } },
        participantCookie(anna.id, room.id),
      );

      expect(status).toBe(503);
      expect(JSON.parse(text).code).toBe('ai_unavailable');
    });
  });

  describe('model and key routes', () => {
    it('lists only the room models under CodeRaum', async () => {
      const { room, anna } = setupRoom();
      const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

      const { status, text } = await getRoute(models, 'http://localhost/api/models', cookie);
      const body = JSON.parse(text);

      expect(status).toBe(200);
      expect(body.modelList.map((model: { name: string; provider: string }) => [model.provider, model.name])).toEqual([
        ['CodeRaum', MODEL_B],
        ['CodeRaum', MODEL_A],
      ]);
      expect(body.providers.map((provider: { name: string }) => provider.name)).toEqual(['CodeRaum']);
      expect(body.defaultProvider.name).toBe('CodeRaum');

      const other = await getRoute(models, 'http://localhost/api/models/OpenAI', cookie, { provider: 'OpenAI' });
      expect(JSON.parse(other.text).modelList).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('answers 401 for the model list without a session', async () => {
      const { status, text } = await getRoute(models, 'http://localhost/api/models', providerCookies);

      expect(status).toBe(401);
      expect(JSON.parse(text).code).toBe('no_session');
    });

    it('closes the key and provider routes', async () => {
      const { room, anna } = setupRoom();
      const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

      expect((await getRoute(exportApiKeys, 'http://localhost/api/export-api-keys', cookie)).status).toBe(404);
      expect(
        JSON.parse(
          (await getRoute(checkEnvKey, 'http://localhost/api/check-env-key?provider=OpenRouter', cookie)).text,
        ),
      ).toEqual({
        isSet: false,
      });
      expect(
        JSON.parse((await getRoute(configuredProviders, 'http://localhost/api/configured-providers', cookie)).text),
      ).toEqual({
        providers: [],
      });
    });
  });

  it('never puts a server or cookie key into any response (NFR-01)', async () => {
    const { room, anna } = setupRoom();
    const cookie = `${participantCookie(anna.id, room.id)}; ${providerCookies}`;

    useBackend(streamingModel());
    await postChat(chatBody('Hi'), cookie);
    await postEnhancer({ message: 'x', model: MODEL_A, provider: { name: 'CodeRaum' } }, cookie);
    await postLlmCall({ message: 'x', model: MODEL_A, provider: { name: 'CodeRaum' } }, cookie);

    useBackend(failingModel());
    await postChat(chatBody('Hi'), cookie);
    await postEnhancer({ message: 'x', model: MODEL_A, provider: { name: 'CodeRaum' } }, cookie);
    await postChat(chatBody(`[Model: ${MODEL_OTHER}]\n\nHi`), cookie);

    await getRoute(models, 'http://localhost/api/models', cookie);
    await getRoute(exportApiKeys, 'http://localhost/api/export-api-keys', cookie);
    await getRoute(checkEnvKey, 'http://localhost/api/check-env-key?provider=OpenRouter', cookie);
    await getRoute(configuredProviders, 'http://localhost/api/configured-providers', cookie);

    const all = responses.join('\n');
    expect(all.length).toBeGreaterThan(0);

    for (const secret of SECRETS) {
      expect(all).not.toContain(secret);
    }
  });
});
