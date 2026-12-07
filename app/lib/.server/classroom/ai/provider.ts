import { wrapLanguageModel, type LanguageModel } from 'ai';
import { createBackendModel } from './backend';
import { getAiContext } from './context';
import { modelNotAllowedError } from './errors';
import { createMeteringMiddleware } from './metering';
import { getClassroomConfig, isClassroomMode } from '~/lib/.server/classroom/config';
import { errors } from '~/lib/.server/classroom/errors';
import type { RoomModel } from '~/lib/classroom/types';
import { LLMManager } from '~/lib/modules/llm/manager';
import CodeRaumProvider, { CODERAUM_PROVIDER_NAME, setCodeRaumBackend } from '~/lib/modules/llm/providers/coderaum';
import type { ModelInfo } from '~/lib/modules/llm/types';

/*
 * Installs the CodeRaum provider (DESIGN §4). In classroom mode the LLM
 * manager only sees this provider, so no code path can reach another
 * provider, cookie API keys or cookie base URLs.
 */

const DEFAULT_CONTEXT_TOKENS = 128_000;

export function toModelInfo(model: RoomModel): ModelInfo {
  return {
    name: model.id,
    label: model.label || model.id,
    provider: CODERAUM_PROVIDER_NAME,
    maxTokenAllowed: DEFAULT_CONTEXT_TOKENS,
  };
}

/** Backend model with metering for the current AI context. */
export function getCodeRaumModel(modelId: string): LanguageModel {
  const ctx = getAiContext();

  if (!ctx) {
    throw errors.noSession();
  }

  if (!ctx.roomModels.some((model) => model.id === modelId)) {
    throw modelNotAllowedError();
  }

  const config = getClassroomConfig();

  return wrapLanguageModel({
    model: createBackendModel(config, modelId) as Parameters<typeof wrapLanguageModel>[0]['model'],
    middleware: createMeteringMiddleware({
      roomId: ctx.roomId,
      participantId: ctx.participantId,
      kind: ctx.kind,
      model: modelId,
      provider: config.aiProvider,
      ctx,
    }),
  });
}

const codeRaumProvider = new CodeRaumProvider();

export function getCodeRaumProvider(): CodeRaumProvider {
  return codeRaumProvider;
}

export function installCodeRaumProvider() {
  setCodeRaumBackend({
    listModels: () => getAiContext()?.roomModels.map(toModelInfo) ?? [],
    getModel: getCodeRaumModel,
  });

  LLMManager.setProviderLock(() => (isClassroomMode() ? codeRaumProvider : undefined));
}

installCodeRaumProvider();
