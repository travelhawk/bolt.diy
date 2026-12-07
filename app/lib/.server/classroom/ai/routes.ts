import { runWithAiContext, type AiContext } from './context';
import { modelNoImagesError } from './errors';
import { requireRoomAiAccess } from './gate';
import { getRequestedChatModel, lastUserMessageHasImages, rewriteChatMessages, stripImages } from './messages';
import { getCodeRaumProvider, toModelInfo } from './provider';
import { readJsonBody } from '~/lib/.server/api/read-body';
import { REQUEST_LIMITS } from '~/lib/.server/api/schemas';
import { getParticipantSession } from '~/lib/.server/classroom/auth';
import { isClassroomMode } from '~/lib/.server/classroom/config';
import { errors, handleRouteError, jsonOk, toJsonResponse } from '~/lib/.server/classroom/errors';
import { getCachedImageSupport } from '~/lib/.server/classroom/models';
import { parseRoomModels } from '~/lib/.server/classroom/rooms';
import { CODERAUM_PROVIDER_NAME } from '~/lib/modules/llm/providers/coderaum';

/*
 * Minimal hooks for the upstream AI routes (DESIGN §4). In classroom mode:
 * gate the request, rewrite provider/model to the room model, drop cookie
 * API keys and provider settings, and run the upstream handler inside the
 * AI context. With CLASSROOM_MODE=off every hook is a no-op.
 */

export type AiRouteKind = 'chat' | 'enhance' | 'llmcall';

type RouteArgs = { request: Request; context?: any };

/** Cookies the upstream routes read keys and base URLs from. */
const PROVIDER_COOKIES = new Set(['apiKeys', 'providers']);

function envOf(args: RouteArgs) {
  return args.context?.cloudflare?.env;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copy of the request with a new JSON body and without provider cookies. */
function forwardRequest(request: Request, body: unknown): Request {
  const headers = new Headers(request.headers);
  headers.delete('content-length');

  const cookie = headers.get('cookie');

  if (cookie) {
    const kept = cookie
      .split(';')
      .filter((part) => !PROVIDER_COOKIES.has(part.split('=')[0].trim()))
      .join(';');

    if (kept.trim()) {
      headers.set('cookie', kept);
    } else {
      headers.delete('cookie');
    }
  }

  return new Request(request.url, {
    method: request.method,
    headers,
    body: JSON.stringify(body),
    signal: request.signal,
  });
}

/**
 * Images and the room model (FR-17). Only a model known to be text-only is
 * restricted (stored flag, else the cached backend list); unknown passes, so
 * a missing capability list never blocks a working model. A new message with
 * images fails with a German error; images from earlier turns are dropped so
 * the chat can go on with a text-only model.
 */
function applyImageSupport(ctx: AiContext, messages: unknown): unknown {
  const stored = ctx.roomModels.find((entry) => entry.id === ctx.model)?.supportsImages;
  const supportsImages = stored ?? getCachedImageSupport(ctx.model);

  if (supportsImages !== false) {
    return messages;
  }

  if (lastUserMessageHasImages(messages)) {
    throw modelNoImagesError();
  }

  return stripImages(messages);
}

function rewriteBody(kind: AiRouteKind, body: Record<string, unknown>, model: string): Record<string, unknown> {
  const { apiKeys: _apiKeys, ...rest } = body;

  if (kind === 'chat') {
    return { ...rest, messages: rewriteChatMessages(body.messages, model) };
  }

  const provider = isObject(body.provider) ? body.provider : {};

  return { ...rest, model, provider: { ...provider, name: CODERAUM_PROVIDER_NAME } };
}

/**
 * Text responses (enhancer, llmcall): wait for the first chunk. When the
 * backend failed before any output, answer with the German JSON error
 * instead of an empty or generic 200 stream.
 */
async function failEarly(response: Response, ctx: AiContext): Promise<Response> {
  if (!response.ok || !response.body) {
    return response;
  }

  const reader = response.body.getReader();

  let first: ReadableStreamReadResult<Uint8Array>;

  for (;;) {
    first = await reader.read();

    if (first.done || first.value.byteLength > 0) {
      break;
    }
  }

  if (ctx.failure) {
    await reader.cancel().catch(() => undefined);
    return toJsonResponse(ctx.failure);
  }

  const firstChunk = first.done ? undefined : first.value;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (firstChunk) {
        controller.enqueue(firstChunk);
      }

      if (first.done) {
        controller.close();
      }
    },
    async pull(controller) {
      try {
        const next = await reader.read();

        if (next.done) {
          controller.close();
        } else {
          controller.enqueue(next.value);
        }
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });

  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/** Wrap an upstream AI action (chat, enhancer, llmcall) with the classroom gate. */
export function withClassroomAi<A extends RouteArgs>(
  kind: AiRouteKind,
  handler: (args: A) => Promise<Response>,
): (args: A) => Promise<Response> {
  return async (args: A) => {
    if (!isClassroomMode(envOf(args))) {
      return handler(args);
    }

    try {
      const maxBytes = kind === 'chat' ? REQUEST_LIMITS.MAX_CHAT_BODY_BYTES : REQUEST_LIMITS.MAX_LLMCALL_BODY_BYTES;
      const body = await readJsonBody<unknown>(args.request, { maxBytes });

      if (!isObject(body)) {
        throw errors.invalidRequest();
      }

      const requested =
        kind === 'chat'
          ? getRequestedChatModel(body.messages)
          : typeof body.model === 'string'
            ? body.model
            : undefined;

      const ctx = requireRoomAiAccess(args.request, { kind, model: requested });

      if (kind === 'chat') {
        body.messages = applyImageSupport(ctx, body.messages);
      }

      const request = forwardRequest(args.request, rewriteBody(kind, body, ctx.model));

      const response = await runWithAiContext(ctx, () => handler({ ...args, request }));

      return kind === 'chat' ? response : await failEarly(response, ctx);
    } catch (error) {
      return handleRouteError(error, 'ai_route_error');
    }
  };
}

/** GET /api/models (and /api/models/:provider) in classroom mode: only the room's models. */
export function classroomModelsResponse(
  request: Request,
  params: { provider?: string },
  env?: unknown,
): Response | undefined {
  if (!isClassroomMode(env as object | undefined)) {
    return undefined;
  }

  try {
    const session = getParticipantSession(request);

    if (!session) {
      return toJsonResponse(errors.noSession());
    }

    const { room } = session;

    const models = parseRoomModels(room)
      .sort((a, b) => Number(b.id === room.default_model) - Number(a.id === room.default_model))
      .map(toModelInfo);

    const provider = {
      name: getCodeRaumProvider().name,
      staticModels: models,
    };

    return jsonOk({
      modelList: params.provider && params.provider !== CODERAUM_PROVIDER_NAME ? [] : models,
      providers: [provider],
      defaultProvider: provider,
    });
  } catch (error) {
    return handleRouteError(error, 'models_route_error');
  }
}

export type KeyRoute = 'export-api-keys' | 'check-env-key' | 'configured-providers';

/** Key and provider-config routes are closed in classroom mode (FR-10, NFR-01). */
export function classroomKeyRouteResponse(route: KeyRoute, request: Request, env?: unknown): Response | undefined {
  if (!isClassroomMode(env as object | undefined)) {
    return undefined;
  }

  switch (route) {
    case 'check-env-key':
      return jsonOk({ isSet: new URL(request.url).searchParams.get('provider') === CODERAUM_PROVIDER_NAME });
    case 'configured-providers':
      return jsonOk({ providers: [] });
    default:
      return Response.json(
        { error: true, code: 'not_found', message: 'Not found', statusCode: 404 },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
  }
}
