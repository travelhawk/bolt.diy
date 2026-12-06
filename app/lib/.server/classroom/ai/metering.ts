import type { LanguageModelMiddleware } from 'ai';
import type { AiContext } from './context';
import { aiUnavailableError, isAbortLike } from './errors';
import { recordUsage, type CostSource, type UsageKind, type UsageStatus } from '~/lib/.server/classroom/budget';
import { getClassroomConfig, type AiProviderKind } from '~/lib/.server/classroom/config';
import { logError, logEvent } from '~/lib/.server/classroom/log';
import { getModelPricing } from '~/lib/.server/classroom/models';

/*
 * Metering middleware (FR-09, DESIGN §4). Records one usage row per model
 * call with the real cost when the backend reports it:
 *   providerMetadata.gateway.cost -> providerMetadata.openrouter.usage.cost
 *   -> tokens x price from the backend model list (cached) -> fallback env price.
 * Ollama is free. Aborted calls are charged with an estimate. A call that fails
 * before any output (gateway down) records nothing (FR-08).
 */

export interface MeterTarget {
  roomId: string;
  participantId: string;
  kind: UsageKind;
  model: string;
  provider: AiProviderKind;

  /** Request context: receives `failure` when the backend fails before any output. */
  ctx?: AiContext;
}

type Usage = {
  inputTokens?: { total?: number | undefined };
  outputTokens?: { total?: number | undefined };
};

type Metadata = Record<string, Record<string, unknown> | undefined> | undefined;

type WrapStreamOptions = Parameters<NonNullable<LanguageModelMiddleware['wrapStream']>>[0];
type StreamPart =
  Awaited<ReturnType<WrapStreamOptions['doStream']>>['stream'] extends ReadableStream<infer P> ? P : never;

const PRICE_LOOKUP_TIMEOUT_MS = 3000;
const FILE_PART_CHARS = 4000;

function finite(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }

  const number = Number(value);

  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

/** Cost reported by the backend in the provider metadata, if any. */
export function reportedCost(metadata: Metadata): { cost: number; source: CostSource } | undefined {
  const gatewayCost = finite(metadata?.gateway?.cost);

  if (gatewayCost !== undefined) {
    return { cost: gatewayCost, source: 'gateway' };
  }

  const openRouterUsage = metadata?.openrouter?.usage as { cost?: unknown } | undefined;
  const openRouterCost = finite(openRouterUsage?.cost);

  if (openRouterCost !== undefined) {
    return { cost: openRouterCost, source: 'openrouter' };
  }

  return undefined;
}

async function lookupPricing(model: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), PRICE_LOOKUP_TIMEOUT_MS);
  });

  try {
    return await Promise.race([getModelPricing(model), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Conservative token-price estimate: backend price list, else the env fallback price. */
export async function estimateCost(model: string, inputTokens: number, outputTokens: number): Promise<number> {
  const config = getClassroomConfig();
  const pricing = await lookupPricing(model);
  const known = pricing && (pricing.inputPerMTok > 0 || pricing.outputPerMTok > 0);

  const inputPrice = known ? pricing.inputPerMTok : config.fallbackPriceInputPerMTok;
  const outputPrice = known ? pricing.outputPerMTok : config.fallbackPriceOutputPerMTok;

  return (inputTokens * inputPrice + outputTokens * outputPrice) / 1_000_000;
}

/** Rough prompt size in characters (text, tool calls and results, tool definitions). */
export function promptChars(params: { prompt?: unknown; tools?: unknown }): number {
  let chars = 0;

  const prompt = Array.isArray(params.prompt) ? params.prompt : [];

  for (const message of prompt as Array<{ content?: unknown }>) {
    if (typeof message?.content === 'string') {
      chars += message.content.length;
      continue;
    }

    if (!Array.isArray(message?.content)) {
      continue;
    }

    for (const part of message.content as Array<Record<string, unknown>>) {
      if (part?.type === 'text' || part?.type === 'reasoning') {
        chars += typeof part.text === 'string' ? part.text.length : 0;
      } else if (part?.type === 'file') {
        chars += FILE_PART_CHARS;
      } else if (part) {
        chars += JSON.stringify(part.input ?? part.output ?? '').length;
      }
    }
  }

  if (params.tools) {
    chars += JSON.stringify(params.tools).length;
  }

  return chars;
}

const tokensFromChars = (chars: number) => Math.ceil(chars / 4);

/*
 * Without usage data, an aborted call is charged by elapsed time as well:
 * reasoning models produce hidden (but billed) tokens before any visible text.
 * 100 tokens/s is on the high side for the small models a class uses.
 */
const ABORT_TOKENS_PER_SECOND = 100;
const ABORT_MAX_OUTPUT_TOKENS = 16_000;

interface RecordEntry {
  status: UsageStatus;
  usage?: Usage;
  metadata?: Metadata;
  inputChars: number;
  outputChars: number;

  /** For aborted calls: time since the request started and its output cap. */
  elapsedMs?: number;
  maxOutputTokens?: number;
}

export function estimateOutputTokens(entry: RecordEntry): number {
  const fromChars = tokensFromChars(entry.outputChars);

  if (entry.status !== 'aborted' || entry.elapsedMs === undefined) {
    return fromChars;
  }

  const cap = Math.min(finite(entry.maxOutputTokens) ?? ABORT_MAX_OUTPUT_TOKENS, ABORT_MAX_OUTPUT_TOKENS);

  // The first second is network and prompt processing, not output.
  const fromTime = Math.floor((Math.max(0, entry.elapsedMs - 1000) / 1000) * ABORT_TOKENS_PER_SECOND);

  return Math.max(fromChars, Math.min(fromTime, cap));
}

/* Usage records still being written; the server awaits them on shutdown. */
const pendingRecords = new Set<Promise<void>>();

export function flushPendingUsage(timeoutMs = 3000): Promise<void> {
  if (pendingRecords.size === 0) {
    return Promise.resolve();
  }

  return Promise.race([
    Promise.allSettled([...pendingRecords]).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs).unref?.()),
  ]);
}

(globalThis as { __codeRaumFlushUsage?: (timeoutMs?: number) => Promise<void> }).__codeRaumFlushUsage =
  flushPendingUsage;

function record(target: MeterTarget, entry: RecordEntry): Promise<void> {
  const pending = recordNow(target, entry).finally(() => pendingRecords.delete(pending));
  pendingRecords.add(pending);

  return pending;
}

async function recordNow(target: MeterTarget, entry: RecordEntry) {
  try {
    const inputTokens = finite(entry.usage?.inputTokens?.total) ?? tokensFromChars(entry.inputChars);
    const outputTokens = finite(entry.usage?.outputTokens?.total) ?? estimateOutputTokens(entry);

    let costUsd: number;
    let costSource: CostSource;

    if (target.provider === 'ollama') {
      costUsd = 0;
      costSource = 'free';
    } else {
      const reported = reportedCost(entry.metadata);

      /*
       * A reported cost of 0 for a call that used tokens is not trusted (seen
       * with some gateway routes): fall back to the conservative token-price
       * estimate so budgets still run down (FR-09, NFR-03).
       */
      const usedTokens = inputTokens + outputTokens > 0;

      if (reported && (reported.cost > 0 || !usedTokens)) {
        costUsd = reported.cost;
        costSource = reported.source;
      } else {
        costUsd = await estimateCost(target.model, inputTokens, outputTokens);
        costSource = 'estimate';
      }
    }

    recordUsage({
      roomId: target.roomId,
      participantId: target.participantId,
      model: target.model,
      kind: target.kind,
      inputTokens,
      outputTokens,
      costUsd,
      costSource,
      status: entry.status,
    });

    logEvent('ai_usage', {
      room: target.roomId,
      participant: target.participantId,
      model: target.model,
      kind: target.kind,
      status: entry.status,
      source: costSource,
      cost: Number(costUsd.toFixed(6)),
    });
  } catch (error) {
    logError('ai_usage_record_failed', error, { room: target.roomId });
  }
}

function markFailure(target: MeterTarget, error: unknown) {
  if (target.ctx && !isAbortLike(error)) {
    target.ctx.failure = aiUnavailableError();
  }
}

function clearFailure(target: MeterTarget) {
  if (target.ctx) {
    target.ctx.failure = undefined;
  }
}

function contentChars(content: unknown): number {
  if (!Array.isArray(content)) {
    return 0;
  }

  return content.reduce((sum: number, part: Record<string, unknown>) => {
    if (typeof part?.text === 'string') {
      return sum + part.text.length;
    }

    return sum + (typeof part?.input === 'string' ? part.input.length : 0);
  }, 0);
}

function deltaChars(part: Record<string, unknown>): number {
  if (typeof part.delta === 'string') {
    return part.delta.length;
  }

  if (part.type === 'tool-call' && typeof part.input === 'string') {
    return part.input.length;
  }

  return 0;
}

export function createMeteringMiddleware(target: MeterTarget): LanguageModelMiddleware {
  return {
    specificationVersion: 'v4',

    wrapGenerate: async ({ doGenerate, params }) => {
      let result: Awaited<ReturnType<typeof doGenerate>>;

      const startedAt = Date.now();

      try {
        result = await doGenerate();
      } catch (error) {
        if (isAbortLike(error) || params.abortSignal?.aborted) {
          // The backend may already have processed the prompt: charge an estimate.
          await record(target, {
            status: 'aborted',
            inputChars: promptChars(params),
            outputChars: 0,
            elapsedMs: Date.now() - startedAt,
            maxOutputTokens: params.maxOutputTokens,
          });
        } else {
          // Failed before any output: nothing is charged (FR-08).
          markFailure(target, error);
        }

        throw error;
      }

      clearFailure(target);
      await record(target, {
        status: 'ok',
        usage: result.usage,
        metadata: result.providerMetadata as Metadata,
        inputChars: promptChars(params),
        outputChars: contentChars(result.content),
      });

      return result;
    },

    wrapStream: async ({ doStream, params }) => {
      let result: Awaited<ReturnType<typeof doStream>>;

      const startedAt = Date.now();

      try {
        result = await doStream();
      } catch (error) {
        if (isAbortLike(error) || params.abortSignal?.aborted) {
          // Aborted before the stream started: the prompt may already be billed.
          await record(target, {
            status: 'aborted',
            inputChars: promptChars(params),
            outputChars: 0,
            elapsedMs: Date.now() - startedAt,
            maxOutputTokens: params.maxOutputTokens,
          });
        } else {
          // Failed before any output: nothing is charged (FR-08).
          markFailure(target, error);
        }

        throw error;
      }

      const reader = result.stream.getReader();

      let outputChars = 0;
      let sawError = false;
      let settled = false;

      const settle = async (status: UsageStatus, usage?: Usage, metadata?: Metadata) => {
        if (settled) {
          return;
        }

        settled = true;
        await record(target, {
          status,
          usage,
          metadata,
          inputChars: promptChars(params),
          outputChars,
          elapsedMs: Date.now() - startedAt,
          maxOutputTokens: params.maxOutputTokens,
        });
      };

      const stream = new ReadableStream<StreamPart>({
        async pull(controller) {
          let next: Awaited<ReturnType<typeof reader.read>>;

          try {
            next = await reader.read();
          } catch (error) {
            if (isAbortLike(error) || params.abortSignal?.aborted) {
              await settle('aborted');
            } else if (outputChars > 0) {
              await settle('error');
            } else {
              settled = true;
              markFailure(target, error);
            }

            controller.error(error);

            return;
          }

          if (next.done) {
            // Ended without a finish part: charge what was produced.
            if (!settled && (outputChars > 0 || params.abortSignal?.aborted)) {
              await settle(params.abortSignal?.aborted ? 'aborted' : 'error');
            }

            settled = true;
            controller.close();

            return;
          }

          const part = next.value as Record<string, unknown>;
          const chars = deltaChars(part);

          if (chars > 0) {
            outputChars += chars;
            clearFailure(target);
          }

          if (part.type === 'error') {
            sawError = true;

            if (outputChars === 0) {
              markFailure(target, part.error);
            }
          } else if (part.type === 'finish') {
            if (sawError && outputChars === 0) {
              settled = true; // failed before any output: nothing charged
            } else {
              await settle(sawError ? 'error' : 'ok', part.usage as Usage, part.providerMetadata as Metadata);
            }
          }

          controller.enqueue(next.value);
        },

        async cancel(reason) {
          await settle('aborted');
          await reader.cancel(reason);
        },
      });

      return { ...result, stream };
    },
  };
}
