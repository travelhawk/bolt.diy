import { AsyncLocalStorage } from 'node:async_hooks';
import type { UsageKind } from '~/lib/.server/classroom/budget';
import type { ClassroomError } from '~/lib/.server/classroom/errors';
import type { RoomModel } from '~/lib/classroom/types';
import type { Locale } from '~/lib/i18n/t';

/*
 * Per-request AI context (DESIGN §4). The route wrapper runs the upstream
 * handler inside `runWithAiContext`; the CodeRaum provider reads it when it
 * creates a model instance and hands it to the metering middleware.
 */

export interface AiContext {
  roomId: string;
  participantId: string;
  kind: UsageKind;

  /** Validated model for this request (in the room allowlist). */
  model: string;
  roomModels: RoomModel[];
  locale: Locale;

  /** Set by the metering middleware when the backend fails; read by the route wrapper. */
  failure?: ClassroomError;
}

const storage = new AsyncLocalStorage<AiContext>();

export function runWithAiContext<T>(ctx: AiContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function getAiContext(): AiContext | undefined {
  return storage.getStore();
}

/**
 * Bind a callback to the current AI context. Needed for callbacks that the
 * AI SDK may call from a stream consumer outside the request's async chain.
 */
export function bindAiContext<F extends (...args: any[]) => any>(fn: F): F {
  return storage.getStore() ? (AsyncLocalStorage.bind(fn) as F) : fn;
}
