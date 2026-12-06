import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { createGateway, type LanguageModel } from 'ai';
import type { ClassroomConfig } from '~/lib/.server/classroom/config';
import OllamaProvider from '~/lib/modules/llm/providers/ollama';

/*
 * The configured AI backend (DESIGN §1/§4). Keys and base URLs come only from
 * the server environment, never from cookies or the request.
 */

let ollama: OllamaProvider | undefined;

export function createBackendModel(config: ClassroomConfig, modelId: string): LanguageModel {
  switch (config.aiProvider) {
    case 'openrouter':
      return createOpenRouter({
        apiKey: config.openRouterApiKey,
        baseURL: config.openRouterBaseUrl,
        compatibility: 'strict',
      }).chat(modelId, { usage: { include: true } });

    case 'ollama':
      // Existing Ollama path (num_ctx, Docker host rewrite) with server env only.
      ollama ??= new OllamaProvider();
      return ollama.getModelInstance({ model: modelId, serverEnv: {} as Env, apiKeys: {}, providerSettings: {} });

    default:
      return createGateway({
        apiKey: config.aiGatewayApiKey,
        ...(config.aiGatewayBaseUrl ? { baseURL: config.aiGatewayBaseUrl } : {}),
      })(modelId);
  }
}
