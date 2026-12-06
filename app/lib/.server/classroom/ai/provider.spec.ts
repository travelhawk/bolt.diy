import { streamText } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runWithAiContext, type AiContext } from './context';
import { getCodeRaumProvider } from './provider';
import { MODEL_A, MODEL_B, MODEL_OTHER, setupRoom } from './test-helpers';
import { getDb } from '~/lib/.server/classroom/db';
import { parseRoomModels } from '~/lib/.server/classroom/rooms';
import { captureError, useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';
import { LLMManager } from '~/lib/modules/llm/manager';

const OPENROUTER_URL = 'http://mock-openrouter.test/api/v1';
const SERVER_KEY = 'sk-or-server-SECRET';
const COOKIE_KEY = 'sk-cookie-SECRET';

function context(): AiContext {
  const { room, anna } = setupRoom();

  return {
    roomId: room.id,
    participantId: anna.id,
    kind: 'chat',
    model: MODEL_A,
    roomModels: parseRoomModels(room),
    locale: 'de',
  };
}

function sse(events: unknown[]): Response {
  const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

const chunk = (delta: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id: 'gen-1',
  model: MODEL_A,
  choices: [{ index: 0, delta, finish_reason: null }],
  ...extra,
});

describe('CodeRaum provider lock', () => {
  useClassroomTestEnv({
    AI_PROVIDER: 'openrouter',
    OPENROUTER_BASE_URL: OPENROUTER_URL,
    OPEN_ROUTER_API_KEY: SERVER_KEY,
  });

  afterEach(() => vi.unstubAllGlobals());

  it('hides every other provider in classroom mode', async () => {
    const manager = LLMManager.getInstance({});

    expect(manager.getProvider('OpenAI')).toBeUndefined();
    expect(manager.getProvider('OpenRouter')).toBeUndefined();
    expect(manager.getProvider('Ollama')).toBeUndefined();
    expect(manager.getProvider('CodeRaum')).toBe(getCodeRaumProvider());
    expect(manager.getDefaultProvider()).toBe(getCodeRaumProvider());
    expect(manager.getAllProviders().map((provider) => provider.name)).toEqual(['CodeRaum']);
  });

  it('lists only the room models, ignoring cookie keys and provider settings', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchSpy);

    const manager = LLMManager.getInstance({});

    const models = await runWithAiContext(context(), () =>
      manager.updateModelList({
        apiKeys: { OpenAI: COOKIE_KEY, OpenRouter: COOKIE_KEY },
        providerSettings: { Ollama: { enabled: true, baseUrl: 'http://evil.example' } },
      }),
    );

    expect(models.map((model) => [model.provider, model.name])).toEqual([
      ['CodeRaum', MODEL_A],
      ['CodeRaum', MODEL_B],
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('streams through the server-configured backend with the server key, never the cookie key or base URL', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () =>
      sse([
        chunk({ role: 'assistant', content: 'Hallo ' }),
        chunk({ content: 'Welt' }),
        chunk(
          {},
          {
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15, cost: 0.00042 },
          },
        ),
      ]),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const ctx = context();

    const text = await runWithAiContext(ctx, async () => {
      const model = getCodeRaumProvider().getModelInstance({
        model: MODEL_A,
        apiKeys: { CodeRaum: COOKIE_KEY, OpenRouter: COOKIE_KEY },
        providerSettings: { CodeRaum: { baseUrl: 'http://evil.example' } },
      } as any);

      const result = streamText({ model, prompt: 'Hi', maxRetries: 0 });

      return result.text;
    });

    expect(text).toBe('Hallo Welt');
    expect(fetchSpy).toHaveBeenCalledOnce();

    const [url, init] = fetchSpy.mock.calls[0];
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body));

    expect(String(url)).toBe(`${OPENROUTER_URL}/chat/completions`);
    expect(headers.get('authorization')).toBe(`Bearer ${SERVER_KEY}`);
    expect(JSON.stringify([...headers])).not.toContain(COOKIE_KEY);
    expect(body).toMatchObject({ model: MODEL_A, usage: { include: true } });

    expect(getDb().prepare('SELECT cost_usd, cost_source, input_tokens, output_tokens FROM usage').all()).toEqual([
      { cost_usd: 0.00042, cost_source: 'openrouter', input_tokens: 12, output_tokens: 3 },
    ]);
  });

  it('refuses to create a model without an AI context or for a model outside the room', () => {
    expect(captureError(() => getCodeRaumProvider().getModelInstance({ model: MODEL_A }))).toMatchObject({
      statusCode: 401,
      code: 'no_session',
    });

    expect(
      captureError(() =>
        runWithAiContext(context(), () => getCodeRaumProvider().getModelInstance({ model: MODEL_OTHER })),
      ),
    ).toMatchObject({ statusCode: 403, code: 'model_not_allowed' });
  });

  it('releases the lock when CLASSROOM_MODE=off', () => {
    vi.stubEnv('CLASSROOM_MODE', 'off');

    const manager = LLMManager.getInstance({});
    expect(manager.getProvider('OpenRouter')?.name).toBe('OpenRouter');
    expect(manager.getProvider('CodeRaum')).toBeUndefined();
    expect(manager.getDefaultProvider().name).toBe('OpenRouter');
  });
});
