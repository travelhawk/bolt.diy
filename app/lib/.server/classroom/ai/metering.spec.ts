import { generateText, streamText, wrapLanguageModel } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiContext } from './context';
import { createMeteringMiddleware, estimateOutputTokens, flushPendingUsage, type MeterTarget } from './metering';
import { failingModel, MODEL_A, setupRoom, streamingModel, textParts, usage } from './test-helpers';
import { getDb } from '~/lib/.server/classroom/db';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';

const { getModelPricing } = vi.hoisted(() => ({ getModelPricing: vi.fn() }));

vi.mock('~/lib/.server/classroom/models', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/lib/.server/classroom/models')>()),
  getModelPricing,
}));

type UsageRow = {
  room_id: string;
  participant_id: string;
  model: string;
  kind: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  cost_source: string;
  status: string;
};

const rows = () => getDb().prepare('SELECT * FROM usage ORDER BY id').all() as UsageRow[];

function target(overrides: Partial<MeterTarget> = {}): MeterTarget & { ctx: AiContext } {
  const { room, anna } = setupRoom();

  const ctx: AiContext = {
    roomId: room.id,
    participantId: anna.id,
    kind: 'chat',
    model: MODEL_A,
    roomModels: [],
    locale: 'de',
  };

  return {
    roomId: room.id,
    participantId: anna.id,
    kind: 'chat',
    model: MODEL_A,
    provider: 'gateway',
    ctx,
    ...overrides,
  };
}

function metered(model: MockLanguageModelV4, meter: MeterTarget) {
  return wrapLanguageModel({ model, middleware: createMeteringMiddleware(meter) });
}

async function runStream(model: MockLanguageModelV4, meter: MeterTarget) {
  const result = streamText({ model: metered(model, meter), prompt: 'Bau mir eine Seite.', maxRetries: 0 });
  await result.consumeStream();
}

describe('metering middleware', () => {
  useClassroomTestEnv({ FALLBACK_PRICE_INPUT_PER_MTOK: '15', FALLBACK_PRICE_OUTPUT_PER_MTOK: '75' });

  beforeEach(() => {
    getModelPricing.mockReset();
    getModelPricing.mockResolvedValue(undefined);
  });

  it('records the cost reported by the AI Gateway', async () => {
    const meter = target();
    await runStream(
      streamingModel(
        textParts('Hallo', { usage: usage(1200, 300), providerMetadata: { gateway: { cost: '0.0123' } } }),
      ),
      meter,
    );

    expect(rows()).toEqual([
      expect.objectContaining({
        room_id: meter.roomId,
        participant_id: meter.participantId,
        model: MODEL_A,
        kind: 'chat',
        input_tokens: 1200,
        output_tokens: 300,
        cost_usd: 0.0123,
        cost_source: 'gateway',
        status: 'ok',
      }),
    ]);
    expect(getModelPricing).not.toHaveBeenCalled();
  });

  it('estimates from token prices when the gateway reports 0 for a call that used tokens', async () => {
    getModelPricing.mockResolvedValue({ inputPerMTok: 0.3, outputPerMTok: 1.2 });

    const meter = target();
    await runStream(
      streamingModel(textParts('Hallo', { usage: usage(10_000, 1_000), providerMetadata: { gateway: { cost: '0' } } })),
      meter,
    );

    expect(rows()).toEqual([expect.objectContaining({ cost_source: 'estimate', cost_usd: expect.closeTo(0.0042, 8) })]);
  });

  it('records the cost reported by OpenRouter usage accounting', async () => {
    const meter = target({ provider: 'openrouter' });
    await runStream(
      streamingModel(textParts('Hallo', { providerMetadata: { openrouter: { usage: { cost: 0.004 } } } })),
      meter,
    );

    expect(rows()).toEqual([expect.objectContaining({ cost_usd: 0.004, cost_source: 'openrouter', status: 'ok' })]);
  });

  it('estimates the cost from the backend price list when no cost is reported', async () => {
    getModelPricing.mockResolvedValue({ id: MODEL_A, name: 'Claude', inputPerMTok: 3, outputPerMTok: 15 });

    await runStream(streamingModel(textParts('Hallo', { usage: usage(1_000_000, 100_000) })), target());

    expect(rows()).toEqual([expect.objectContaining({ cost_source: 'estimate', status: 'ok' })]);
    expect(rows()[0].cost_usd).toBeCloseTo(3 + 1.5, 6);
    expect(getModelPricing).toHaveBeenCalledWith(MODEL_A);
  });

  it('falls back to the conservative env price when the model price is unknown', async () => {
    await runStream(streamingModel(textParts('Hallo', { usage: usage(1_000_000, 100_000) })), target());

    expect(rows()[0]).toMatchObject({ cost_source: 'estimate', status: 'ok' });
    expect(rows()[0].cost_usd).toBeCloseTo(15 + 7.5, 6);
  });

  it('charges nothing for Ollama', async () => {
    await runStream(
      streamingModel(textParts('Hallo', { providerMetadata: { gateway: { cost: 1 } } })),
      target({ provider: 'ollama' }),
    );

    expect(rows()).toEqual([expect.objectContaining({ cost_usd: 0, cost_source: 'free', status: 'ok' })]);
  });

  it('records an estimate when the client aborts the stream', async () => {
    const meter = target();

    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 't' });
            controller.enqueue({ type: 'text-delta', id: 't', delta: 'x'.repeat(400) });

            // no finish: the request is cancelled mid-stream
          },
        }) as any,
      }),
    });

    const { stream } = await metered(model, meter).doStream({
      prompt: [{ role: 'user', content: [{ type: 'text', text: 'y'.repeat(4000) }] }],
    } as any);

    const reader = stream.getReader();

    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      if ((part.value as { type: string }).type === 'text-delta') {
        break;
      }
    }

    await reader.cancel('client closed');

    expect(rows()).toEqual([
      expect.objectContaining({ status: 'aborted', cost_source: 'estimate', input_tokens: 1000, output_tokens: 100 }),
    ]);
    expect(rows()[0].cost_usd).toBeCloseTo((1000 * 15 + 100 * 75) / 1_000_000, 9);
  });

  it('records an estimate when an AbortSignal stops streamText', async () => {
    const meter = target();
    const abort = new AbortController();

    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 't' });
            controller.enqueue({ type: 'text-delta', id: 't', delta: 'Hallo ' });
          },
        }) as any,
      }),
    });

    const result = streamText({ model: metered(model, meter), prompt: 'Hi', abortSignal: abort.signal, maxRetries: 0 });

    for await (const text of result.textStream) {
      if (text) {
        abort.abort();
      }
    }

    await vi.waitFor(() => expect(rows()).toEqual([expect.objectContaining({ status: 'aborted' })]));
  });

  it('records an estimate when the stream is aborted before it starts', async () => {
    const meter = target();
    const abort = new AbortController();
    const prompt = [{ role: 'user', content: [{ type: 'text', text: 'y'.repeat(4000) }] }];

    const model = new MockLanguageModelV4({
      doStream: async () => {
        abort.abort();
        throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
      },
    });

    await expect(metered(model, meter).doStream({ prompt, abortSignal: abort.signal } as any)).rejects.toThrow(
      'aborted',
    );

    expect(rows()).toEqual([
      expect.objectContaining({ status: 'aborted', cost_source: 'estimate', input_tokens: 1000, output_tokens: 0 }),
    ]);
    expect(rows()[0].cost_usd).toBeCloseTo((1000 * 15) / 1_000_000, 9);
    expect(meter.ctx.failure).toBeUndefined();
  });

  it('records an estimate when a deadline signal aborts the stream before it starts', async () => {
    const meter = target();
    const deadline = new AbortController();
    const timeout = Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });

    const model = new MockLanguageModelV4({
      doStream: async () => {
        deadline.abort(timeout);
        throw timeout;
      },
    });

    await expect(metered(model, meter).doStream({ prompt: [], abortSignal: deadline.signal } as any)).rejects.toThrow(
      'timed out',
    );

    expect(rows()).toEqual([expect.objectContaining({ status: 'aborted', cost_source: 'estimate' })]);
  });

  it('records nothing when the gateway fails before any token (FR-08)', async () => {
    const meter = target();
    await runStream(failingModel(), meter);

    expect(rows()).toEqual([]);
    expect(meter.ctx.failure).toMatchObject({ statusCode: 503, code: 'ai_unavailable' });
  });

  it('records nothing for an error part before any output, even when a finish part follows', async () => {
    const meter = target();
    await runStream(
      streamingModel([
        { type: 'stream-start', warnings: [] },
        { type: 'error', error: Object.assign(new Error('upstream 502'), { statusCode: 502 }) },
        { type: 'finish', finishReason: { unified: 'error', raw: 'error' }, usage: usage(0, 0) },
      ]),
      meter,
    );

    expect(rows()).toEqual([]);
    expect(meter.ctx.failure?.code).toBe('ai_unavailable');
  });

  it('charges an estimate when the stream fails after output was produced', async () => {
    await runStream(
      streamingModel([
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: 'z'.repeat(80) },
        { type: 'error', error: new Error('connection reset') },
      ]),
      target(),
    );

    expect(rows()).toEqual([expect.objectContaining({ status: 'error', cost_source: 'estimate', output_tokens: 20 })]);
  });

  it('records generateText calls and nothing when they fail', async () => {
    const meter = target();
    const model = streamingModel();
    model.doGenerate = async () => ({
      content: [{ type: 'text', text: 'Zusammenfassung' }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: usage(400, 40),
      providerMetadata: { gateway: { cost: 0.002 } },
      warnings: [],
    });

    await generateText({ model: metered(model, meter), prompt: 'Fass zusammen.' });
    await expect(generateText({ model: metered(failingModel(), meter), prompt: 'x', maxRetries: 0 })).rejects.toThrow();

    expect(rows()).toEqual([
      expect.objectContaining({ cost_usd: 0.002, cost_source: 'gateway', input_tokens: 400, output_tokens: 40 }),
    ]);
  });
});

describe('abort estimate and shutdown flush', () => {
  it('charges hidden reasoning time for aborted calls, capped by the output limit', () => {
    const base = { status: 'aborted' as const, inputChars: 0, outputChars: 0 };

    expect(estimateOutputTokens({ ...base, elapsedMs: 500 })).toBe(0);
    expect(estimateOutputTokens({ ...base, elapsedMs: 31_000 })).toBe(3000);
    expect(estimateOutputTokens({ ...base, elapsedMs: 600_000 })).toBe(16_000);
    expect(estimateOutputTokens({ ...base, elapsedMs: 600_000, maxOutputTokens: 4000 })).toBe(4000);
    expect(estimateOutputTokens({ ...base, outputChars: 40_000, elapsedMs: 2000 })).toBe(10_000);
    expect(estimateOutputTokens({ ...base, status: 'ok', outputChars: 400, elapsedMs: 60_000 })).toBe(100);
  });

  it('resolves the shutdown flush right away when nothing is pending', async () => {
    await expect(flushPendingUsage(10)).resolves.toBeUndefined();
    expect((globalThis as { __codeRaumFlushUsage?: unknown }).__codeRaumFlushUsage).toBe(flushPendingUsage);
  });
});
