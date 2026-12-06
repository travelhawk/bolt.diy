import { spawn, type ChildProcess } from 'node:child_process';
import { streamText } from 'ai';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runWithAiContext, type AiContext } from '~/lib/.server/classroom/ai/context';
import { getCodeRaumModel } from '~/lib/.server/classroom/ai/provider';
import { setupRoom } from '~/lib/.server/classroom/ai/test-helpers';
import { getDb } from '~/lib/.server/classroom/db';
import { listBackendModels } from '~/lib/.server/classroom/models';
import { parseRoomModels } from '~/lib/.server/classroom/rooms';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

/*
 * End to end through the real OpenRouter client against scripts/mock-ai-server.mjs:
 * model list with prices, streamed answer with cost, and the failure mode.
 */

let server: ChildProcess;
let baseUrl = '';

beforeAll(async () => {
  server = spawn(process.execPath, ['scripts/mock-ai-server.mjs', '--port', '0', '--delay', '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });

  baseUrl = await new Promise<string>((resolve, reject) => {
    server.stdout?.on('end', () => reject(new Error('mock AI server did not start')));
    server.stdout?.on('data', (data: Buffer) => {
      const match = data.toString().match(/listening on (http:\/\/localhost:\d+)/);

      if (match) {
        resolve(match[1]);
      }
    });
  });
});

afterAll(() => {
  server?.kill();
});

const setFailMode = (mode: string) =>
  fetch(`${baseUrl}/__mock/fail`, { method: 'POST', body: JSON.stringify({ mode }) }).then((response) =>
    response.json(),
  );

describe('mock AI server', () => {
  useClassroomTestEnv({ AI_PROVIDER: 'openrouter', OPEN_ROUTER_API_KEY: 'mock' });

  function context(): AiContext {
    const { room, anna } = setupRoom({
      models: [{ id: 'mock/fast', label: 'Schnell', description: 'schnell und günstig' }],
      defaultModel: 'mock/fast',
    });

    return {
      roomId: room.id,
      participantId: anna.id,
      kind: 'chat',
      model: 'mock/fast',
      roomModels: parseRoomModels(room),
      locale: 'de',
    };
  }

  it('lists models with prices and streams an answer whose cost is recorded', async () => {
    vi.stubEnv('OPENROUTER_BASE_URL', baseUrl);

    const models = await listBackendModels({ force: true });
    const fast = models.find((model) => model.id === 'mock/fast');
    expect(fast?.inputPerMTok).toBeCloseTo(0.2, 9);
    expect(fast?.outputPerMTok).toBeCloseTo(0.8, 9);

    const text = await runWithAiContext(
      context(),
      () => streamText({ model: getCodeRaumModel('mock/fast'), prompt: 'Bau eine Seite', maxRetries: 0 }).text,
    );

    expect(text).toContain('Testantwort vom Mock-Server');

    const [row] = getDb().prepare('SELECT cost_usd, cost_source, status FROM usage').all() as Array<{
      cost_usd: number;
      cost_source: string;
      status: string;
    }>;
    expect(row).toMatchObject({ cost_source: 'openrouter', status: 'ok' });
    expect(row.cost_usd).toBeGreaterThan(0);
  });

  it.each(['500', 'down'])('simulates a failing backend (%s) and charges nothing', async (mode) => {
    vi.stubEnv('OPENROUTER_BASE_URL', baseUrl);
    await setFailMode(mode);

    try {
      const ctx = context();

      const result = streamText({
        model: runWithAiContext(ctx, () => getCodeRaumModel('mock/fast')),
        prompt: 'Hi',
        maxRetries: 0,
      });
      await result.consumeStream();

      expect(getDb().prepare('SELECT COUNT(*) AS n FROM usage').get()).toEqual({ n: 0 });
      expect(ctx.failure?.code).toBe('ai_unavailable');
    } finally {
      await setFailMode('ok');
    }
  });
});
