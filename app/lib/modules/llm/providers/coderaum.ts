import type { LanguageModel } from 'ai';
import { BaseProvider } from '~/lib/modules/llm/base-provider';
import type { ModelInfo } from '~/lib/modules/llm/types';

/*
 * Code-Raum provider: the only provider in classroom mode. It never reads
 * API keys or base URLs from cookies or the request. The server installs the
 * backend (gateway, OpenRouter or Ollama, plus metering) at runtime from
 * app/lib/.server/classroom/ai/provider.ts, so this file stays free of server
 * imports and is safe in the client bundle.
 */

export const CODERAUM_PROVIDER_NAME = 'CodeRaum';

export interface CodeRaumBackend {
  /** Models of the current request's room. */
  listModels(): ModelInfo[];

  /** Backend model with metering for the current request. Throws when the request has no AI context. */
  getModel(modelId: string): LanguageModel;
}

let backend: CodeRaumBackend | undefined;

export function setCodeRaumBackend(next: CodeRaumBackend | undefined) {
  backend = next;
}

export default class CodeRaumProvider extends BaseProvider {
  constructor() {
    super({ name: CODERAUM_PROVIDER_NAME, staticModels: [], config: {} });
  }

  async getDynamicModels(): Promise<ModelInfo[]> {
    return backend?.listModels() ?? [];
  }

  // Room models differ per request: never serve them from the shared provider cache.
  getModelsFromCache(): ModelInfo[] | null {
    return null;
  }

  storeDynamicModels(): void {
    // intentionally empty, see getModelsFromCache
  }

  getModelInstance(options: { model: string }): LanguageModel {
    if (!backend) {
      throw new Error('The CodeRaum provider is not configured on this server.');
    }

    return backend.getModel(options.model);
  }
}
