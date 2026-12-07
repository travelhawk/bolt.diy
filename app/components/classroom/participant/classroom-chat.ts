import { useStore } from '@nanostores/react';
import { useContext, useEffect, useMemo } from 'react';
import { UNSAFE_DataRouterDataContext as DataRouterDataContext } from 'react-router';
import type { TabType } from '~/components/@settings/core/types';
import { classroomStore, isParticipantStore, refreshClassroom } from '~/lib/classroom/store';
import type { BudgetStatus, ClassroomMe } from '~/lib/classroom/types';
import { t } from '~/lib/i18n/t';
import type { ModelInfo } from '~/lib/modules/llm/types';
import type { LlmErrorAlertType } from '~/types/actions';
import type { ProviderInfo } from '~/types/model';

/*
 * Participant mode for the upstream chat UI. Upstream files only call these
 * helpers, so their edits stay small (NFR-07).
 */

export const CLASSROOM_PROVIDER_NAME = 'CodeRaum';

/**
 * Settings tabs participants may open: only connections to their own
 * accounts (deploy to Netlify, Vercel, GitHub; FR-16). No AI provider or key tabs.
 */
export const PARTICIPANT_SETTINGS_TABS: readonly TabType[] = [
  'settings',
  'connectors',
  'github',
  'gitlab',
  'netlify',
  'vercel',
  'supabase',
];

/** Context size shown nowhere in classroom mode; only needed to satisfy ModelInfo. */
const DEFAULT_CONTEXT_TOKENS = 128_000;

export type ParticipantSession = Extract<ClassroomMe, { mode: 'participant' }>;

export function asParticipant(value: ClassroomMe | null | undefined): ParticipantSession | null {
  return value?.mode === 'participant' ? value : null;
}

/**
 * Like `useClassroom()` from ~/lib/classroom/hooks (store first, then root
 * loader data), but also safe outside a data router (tests, isolated
 * renders), where `useRouteLoaderData` would throw.
 */
function useClassroomValue(): ClassroomMe | null {
  const stored = useStore(classroomStore);
  const routerData = useContext(DataRouterDataContext);
  const rootData = routerData?.loaderData?.root as { classroom?: ClassroomMe | null } | undefined;

  return stored ?? rootData?.classroom ?? null;
}

/** Current participant session, or null (plain mode, anonymous, admin). */
export function useParticipant(): ParticipantSession | null {
  return asParticipant(useClassroomValue());
}

/** True in classroom mode (even without a participant session). */
export function useClassroomMode(): boolean {
  return useClassroomValue() !== null;
}

export function toClassroomModelList(session: ParticipantSession): ModelInfo[] {
  return session.room.models.map((model) => ({
    name: model.id,
    label: model.label || model.id,
    provider: CLASSROOM_PROVIDER_NAME,
    maxTokenAllowed: DEFAULT_CONTEXT_TOKENS,
  }));
}

export function toClassroomProvider(session: ParticipantSession): ProviderInfo {
  return { name: CLASSROOM_PROVIDER_NAME, staticModels: toClassroomModelList(session) };
}

/** Keep `current` if the room allows it, else the room default (or the first room model). */
export function pickRoomModel(session: ParticipantSession, current: string | undefined): string {
  const ids = session.room.models.map((model) => model.id);

  if (current && ids.includes(current)) {
    return current;
  }

  if (ids.includes(session.room.defaultModel)) {
    return session.room.defaultModel;
  }

  return ids[0] ?? session.room.defaultModel;
}

/** Short model description from the room settings ("schnell und günstig"). */
export function getRoomModelDescription(session: ParticipantSession | null, modelId: string): string | undefined {
  return session?.room.models.find((model) => model.id === modelId)?.description || undefined;
}

export interface ClassroomChatConfig {
  provider: ProviderInfo;
  providerList: ProviderInfo[];
  modelList: ModelInfo[];
}

/**
 * Synthetic provider + room models for the chat. Stable across budget
 * refreshes: only a change of the room's models creates new objects.
 */
export function useClassroomChatConfig(): ClassroomChatConfig | null {
  const session = useParticipant();
  const key = session ? JSON.stringify([session.room.id, session.room.models, session.room.defaultModel]) : '';

  return useMemo(() => {
    if (!session) {
      return null;
    }

    const provider = toClassroomProvider(session);

    return { provider, providerList: [provider], modelList: provider.staticModels };
  }, [key]);
}

/* ---------- budget ---------- */

export type BudgetLevel = 'ok' | 'low' | 'empty';

/** Share of the personal budget that is left, 0..1. */
export function budgetRatio(budget: BudgetStatus): number {
  const limit = budget.person.limit;

  if (!(limit > 0)) {
    return 0;
  }

  return Math.min(1, Math.max(0, budget.effectiveRemaining / limit));
}

/** `empty` when any budget blocks, `low` under 20 % of the personal budget. */
export function getBudgetLevel(budget: BudgetStatus): BudgetLevel {
  if (budget.blockedBy || budget.effectiveRemaining <= 0) {
    return 'empty';
  }

  return budgetRatio(budget) < 0.2 ? 'low' : 'ok';
}

export function budgetEmptyMessage(budget: BudgetStatus): string {
  switch (budget.blockedBy) {
    case 'room':
      return t('The room budget is used up. Please tell the leader.');
    case 'global':
      return t('The monthly budget is used up. Please tell the leader.');
    default:
      return t('Your budget is used up.');
  }
}

export interface SendBlock {
  reason: 'budget' | 'room_closed';
  message: string;
}

/** Why the AI is off for this participant, or null when sending is allowed. */
export function getSendBlock(session: ParticipantSession | null): SendBlock | null {
  if (!session) {
    return null;
  }

  if (session.room.status === 'closed') {
    return {
      reason: 'room_closed',
      message: t('This room is closed. The AI is off, but you can keep editing and download your project.'),
    };
  }

  if (getBudgetLevel(session.budget) === 'empty') {
    return {
      reason: 'budget',
      message: `${budgetEmptyMessage(session.budget)} ${t('You can keep editing your project.')}`,
    };
  }

  return null;
}

/** While sending is blocked, reload the session this often (admin may raise the budget or reopen the room). */
export const SEND_BLOCK_POLL_MS = 20_000;

/**
 * Keep the session fresh while `blocked`: poll every 20 s and on window
 * focus or when the tab becomes visible. Stops when unblocked or unmounted.
 */
export function useRefreshWhileBlocked(blocked: boolean): void {
  useEffect(() => {
    if (!blocked || typeof window === 'undefined') {
      return undefined;
    }

    const refresh = () => {
      void refreshClassroom();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };

    const timer = window.setInterval(refresh, SEND_BLOCK_POLL_MS);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [blocked]);
}

/* ---------- errors ---------- */

export const CLASSROOM_ERROR_TYPES = new Set<NonNullable<LlmErrorAlertType['errorType']>>([
  'budget',
  'room_closed',
  'ai_unavailable',
  'session',
]);

interface ErrorInfo {
  statusCode?: unknown;
  code?: unknown;
  message?: unknown;
}

/**
 * Map an AI request error to a German alert for participants. Uses the
 * server's `code` first, then the HTTP status. Never mentions API keys.
 */
export function mapClassroomError(info: ErrorInfo): LlmErrorAlertType {
  const code = typeof info.code === 'string' ? info.code : '';
  const status = typeof info.statusCode === 'number' ? info.statusCode : 0;
  const serverMessage = typeof info.message === 'string' ? info.message.trim() : '';

  const alert = (
    errorType: NonNullable<LlmErrorAlertType['errorType']>,
    title: string,
    fallback: string,
  ): LlmErrorAlertType => ({
    type: 'error',
    title,
    description: code && serverMessage ? serverMessage : fallback,
    errorType,
  });

  if (code.startsWith('budget_') || status === 402) {
    return alert('budget', t('Budget used up'), t('Your budget is used up.'));
  }

  if (code === 'room_closed') {
    return alert(
      'room_closed',
      t('Room closed'),
      t('This room is closed. The AI is off, but you can keep editing and download your project.'),
    );
  }

  if (code === 'no_session' || status === 401) {
    return alert(
      'session',
      t('Session ended'),
      t('Please join the room again with the link or QR code. Your projects stay in this browser.'),
    );
  }

  if (code === 'rate_limited' || status === 429) {
    return alert('rate_limit', t('Too many requests'), t('Too many requests. Please wait a moment and try again.'));
  }

  if (code === 'model_rejected') {
    return alert(
      'unknown',
      t('Model cannot handle this'),
      t('This model cannot handle the request. Please choose another model or ask the leader.'),
    );
  }

  if (code === 'model_no_images') {
    return alert(
      'unknown',
      t('Model cannot read images'),
      t('This model cannot read images. Please choose a model that reads images or remove the images.'),
    );
  }

  if (code === 'too_large' || status === 413) {
    return {
      type: 'error',
      title: t('Message too large'),
      description: t(
        'The chat is too large to send, often because of images. Remove images or start a new chat and take over the task again.',
      ),
      errorType: 'unknown',
    };
  }

  if (code === 'model_not_allowed') {
    return alert(
      'unknown',
      t('Model not available'),
      t('This model is not available in your room. Please choose another model.'),
    );
  }

  if (code === 'ai_unavailable' || status >= 500 || status === 0) {
    return alert(
      'ai_unavailable',
      t('AI not available'),
      t('The AI is not reachable right now. Please try again in a moment.'),
    );
  }

  return alert('unknown', t('Request failed'), t('Something went wrong. Please try again.'));
}

/** Reload room, participant and budget after an AI request (no-op outside participant mode). */
export function refreshAfterAiRequest(): void {
  if (isParticipantStore.get()) {
    void refreshClassroom();
  }
}

/** Delay of the second refresh after Stop: the server records the aborted charge shortly after. */
export const ABORT_REFRESH_DELAY_MS = 2_000;

/** Refresh now and once more after a short delay, so the budget bar shows the aborted charge. */
export function refreshAfterAbort(): void {
  refreshAfterAiRequest();
  setTimeout(refreshAfterAiRequest, ABORT_REFRESH_DELAY_MS);
}
