import { createGateway } from 'ai';
import { getClassroomConfig, type ClassroomConfig } from './config';
import { ClassroomError } from './errors';
import { logError } from './log';
import type { BackendModel } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';

/*
 * Model list of the configured AI backend, with prices in USD per million
 * tokens. Cached for one hour per backend. Used by the admin room form
 * (FR-04 validation) and by cost estimation in the AI path.
 */

export const MODEL_CACHE_MS = 60 * 60 * 1000;

export const MODEL_LIST_TIMEOUT_MS = 15_000;

let cache: { key: string; at: number; models: BackendModel[] } | undefined;

/** fetch that gives up after `ms`, so a hanging backend ends in the German 503 instead of a stuck request. */
export function fetchWithTimeout(ms: number, base: typeof fetch = fetch): typeof fetch {
  return (input, init) => {
    const timeout = AbortSignal.timeout(ms);

    return base(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
}

function perMTok(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number * 1_000_000 : 0;
}

async function fetchGatewayModels(config: ClassroomConfig): Promise<BackendModel[]> {
  const gateway = createGateway({
    apiKey: config.aiGatewayApiKey,
    ...(config.aiGatewayBaseUrl ? { baseURL: config.aiGatewayBaseUrl } : {}),
    fetch: fetchWithTimeout(MODEL_LIST_TIMEOUT_MS),
  });

  const { models } = await gateway.getAvailableModels();

  return models
    .filter((model) => !model.modelType || model.modelType === 'language')
    .map((model) => ({
      id: model.id,
      name: model.name || model.id,
      inputPerMTok: perMTok(model.pricing?.input),
      outputPerMTok: perMTok(model.pricing?.output),
    }));
}

async function fetchOpenRouterModels(config: ClassroomConfig): Promise<BackendModel[]> {
  const response = await fetch(`${config.openRouterBaseUrl}/models`, {
    headers: config.openRouterApiKey ? { Authorization: `Bearer ${config.openRouterApiKey}` } : {},
    signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`OpenRouter model list failed with status ${response.status}`);
  }

  const body = (await response.json()) as {
    data?: Array<{ id?: unknown; name?: unknown; pricing?: { prompt?: unknown; completion?: unknown } }>;
  };

  return (body.data ?? [])
    .filter(
      (model): model is { id: string; name?: unknown; pricing?: { prompt?: unknown; completion?: unknown } } =>
        typeof model.id === 'string',
    )
    .map((model) => ({
      id: model.id,
      name: typeof model.name === 'string' && model.name ? model.name : model.id,
      inputPerMTok: perMTok(model.pricing?.prompt),
      outputPerMTok: perMTok(model.pricing?.completion),
    }));
}

async function fetchOllamaModels(config: ClassroomConfig): Promise<BackendModel[]> {
  if (!config.ollamaBaseUrl) {
    throw new Error('OLLAMA_API_BASE_URL is not set');
  }

  const response = await fetch(`${config.ollamaBaseUrl}/api/tags`, {
    signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Ollama model list failed with status ${response.status}`);
  }

  const body = (await response.json()) as { models?: Array<{ name?: unknown; model?: unknown }> };

  return (body.models ?? [])
    .map((model) => (typeof model.name === 'string' ? model.name : typeof model.model === 'string' ? model.model : ''))
    .filter(Boolean)
    .map((id) => ({ id, name: id, inputPerMTok: 0, outputPerMTok: 0 }));
}

export function modelsUnavailableError(): ClassroomError {
  return new ClassroomError(
    503,
    'models_unavailable',
    t('The model list is not available right now. Check the AI settings on the server and try again.'),
  );
}

/**
 * List the backend models (cached 1 h). Throws a German 503 ClassroomError
 * when the backend cannot be reached.
 */
export async function listBackendModels(options: { force?: boolean; now?: number } = {}): Promise<BackendModel[]> {
  const config = getClassroomConfig();
  const now = options.now ?? Date.now();
  const key = `${config.aiProvider}|${config.aiGatewayBaseUrl ?? ''}|${config.openRouterBaseUrl}|${config.ollamaBaseUrl ?? ''}`;

  if (!options.force && cache && cache.key === key && now - cache.at < MODEL_CACHE_MS) {
    return cache.models;
  }

  try {
    let models: BackendModel[];

    switch (config.aiProvider) {
      case 'openrouter':
        models = await fetchOpenRouterModels(config);
        break;
      case 'ollama':
        models = await fetchOllamaModels(config);
        break;
      default:
        models = await fetchGatewayModels(config);
    }

    models.sort((a, b) => a.id.localeCompare(b.id));
    cache = { key, at: now, models };

    return models;
  } catch (error) {
    logError('models_list_failed', error, { provider: config.aiProvider });
    throw modelsUnavailableError();
  }
}

/** Price for one model from the cached list, or undefined when unknown. */
export async function getModelPricing(modelId: string): Promise<BackendModel | undefined> {
  try {
    const models = await listBackendModels();
    return models.find((model) => model.id === modelId);
  } catch {
    return undefined;
  }
}

export function clearModelCache() {
  cache = undefined;
}
