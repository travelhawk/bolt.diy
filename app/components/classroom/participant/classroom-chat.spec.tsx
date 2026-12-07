import { render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ABORT_REFRESH_DELAY_MS,
  mapClassroomError,
  pickRoomModel,
  refreshAfterAbort,
  SEND_BLOCK_POLL_MS,
  toClassroomModelList,
  toClassroomProvider,
  useRefreshWhileBlocked,
} from './classroom-chat';
import { budget, participantSession } from './test-fixtures';
import LlmErrorAlert from '~/components/chat/LLMApiAlert';
import { classroomStore } from '~/lib/classroom/store';
import { localeStore } from '~/lib/i18n';

beforeEach(() => localeStore.set('de'));

describe('mapClassroomError', () => {
  it.each([
    [
      { statusCode: 402, code: 'budget_person', message: 'Dein Budget ist aufgebraucht.' },
      'budget',
      'Budget aufgebraucht',
    ],
    [{ statusCode: 402, code: 'budget_room', message: 'Raum leer' }, 'budget', 'Budget aufgebraucht'],
    [{ statusCode: 402, code: 'budget_global', message: 'Monat leer' }, 'budget', 'Budget aufgebraucht'],
    [{ statusCode: 403, code: 'room_closed', message: 'zu' }, 'room_closed', 'Raum geschlossen'],
    [{ statusCode: 401, code: 'no_session', message: 'weg' }, 'session', 'Sitzung beendet'],
    [{ statusCode: 503, code: 'ai_unavailable', message: 'down' }, 'ai_unavailable', 'KI nicht erreichbar'],
    [{ statusCode: 429, code: 'rate_limited', message: 'warte' }, 'rate_limit', 'Zu viele Anfragen'],
    [{ statusCode: 403, code: 'model_not_allowed', message: 'nope' }, 'unknown', 'Modell nicht verfügbar'],
    [{ statusCode: 500, message: 'Failed to fetch' }, 'ai_unavailable', 'KI nicht erreichbar'],
    [{ statusCode: 401, message: 'Invalid API key' }, 'session', 'Sitzung beendet'],
    [{ statusCode: 400, code: 'invalid_request', message: 'kaputt' }, 'unknown', 'Anfrage fehlgeschlagen'],
  ])('%o -> %s', (info, errorType, title) => {
    const alert = mapClassroomError(info);

    expect(alert).toMatchObject({ type: 'error', errorType, title });
    expect(alert.provider).toBeUndefined();
    expect(alert.description).not.toMatch(/api key/i);
  });

  it('keeps the German server message for classroom codes, but not raw English errors', () => {
    expect(mapClassroomError({ statusCode: 402, code: 'budget_room', message: 'Raum leer' }).description).toBe(
      'Raum leer',
    );
    expect(mapClassroomError({ statusCode: 500, message: 'TypeError: fetch failed' }).description).toBe(
      'Die KI ist gerade nicht erreichbar. Bitte versuch es gleich noch einmal.',
    );
  });

  it('asks for another model when the model cannot read images (FR-17)', () => {
    expect(
      mapClassroomError({ statusCode: 400, code: 'model_no_images', message: 'Dieses Modell liest keine Bilder.' }),
    ).toMatchObject({
      type: 'error',
      errorType: 'unknown',
      title: 'Modell liest keine Bilder',
      description: 'Dieses Modell liest keine Bilder.',
    });
    expect(mapClassroomError({ statusCode: 400, code: 'model_no_images' }).description).toBe(
      'Dieses Modell kann keine Bilder lesen. Bitte wähl ein Modell, das Bilder liest, oder entferne die Bilder.',
    );
  });

  it.each([
    [{ statusCode: 413, code: 'too_large', message: 'Die Anfrage ist zu groß.' }],
    [{ statusCode: 413 }],
    [{ statusCode: 413, message: 'Payload Too Large' }],
  ])('explains a too large message for %o (FR-17)', (info) => {
    expect(mapClassroomError(info)).toEqual({
      type: 'error',
      errorType: 'unknown',
      title: 'Nachricht zu groß',
      description:
        'Der Chat ist zu groß zum Senden, oft wegen Bildern. Entferne Bilder oder starte einen neuen Chat und übernimm die Aufgabe noch einmal.',
    });
  });
});

describe('LlmErrorAlert in classroom mode', () => {
  it('shows German title and text for a budget error, without API key hints or English details', () => {
    const alert = mapClassroomError({
      statusCode: 402,
      code: 'budget_person',
      message: 'Dein Budget ist aufgebraucht.',
    });
    render(<LlmErrorAlert alert={alert} clearAlert={() => undefined} />);

    expect(screen.getByRole('heading', { name: 'Budget aufgebraucht' })).toBeInTheDocument();
    expect(screen.getByText('Dein Budget ist aufgebraucht.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/API|Error Details|Fehlerdetails/);
  });

  it('offers to join again after the session ended', () => {
    render(
      <LlmErrorAlert alert={mapClassroomError({ statusCode: 401, code: 'no_session' })} clearAlert={() => undefined} />,
    );

    expect(screen.getByRole('link', { name: 'Neu beitreten' })).toHaveAttribute('href', '/start');
  });

  it('keeps upstream behaviour (details box) for provider errors outside classroom mode', () => {
    localeStore.set('en');
    render(
      <LlmErrorAlert
        alert={{
          type: 'error',
          title: 'Rate Limit Exceeded',
          description: 'slow down',
          provider: 'OpenAI',
          errorType: 'rate_limit',
        }}
        clearAlert={() => undefined}
      />,
    );

    expect(screen.getByText('Rate limit exceeded for OpenAI. Please wait before retrying.')).toBeInTheDocument();
    expect(screen.getByText(/Error details:/)).toHaveTextContent('slow down');
  });
});

describe('room models', () => {
  it('builds a synthetic CodeRaum provider from the room models', () => {
    const session = participantSession();
    const provider = toClassroomProvider(session);

    expect(provider.name).toBe('CodeRaum');
    expect(toClassroomModelList(session).map((model) => [model.name, model.label, model.provider])).toEqual([
      ['anthropic/claude-sonnet-4.5', 'Claude Sonnet', 'CodeRaum'],
      ['google/gemini-flash', 'Gemini Flash', 'CodeRaum'],
    ]);
  });

  it('keeps an allowed model and falls back to the room default otherwise', () => {
    const session = participantSession();

    expect(pickRoomModel(session, 'google/gemini-flash')).toBe('google/gemini-flash');
    expect(pickRoomModel(session, 'claude-3-5-sonnet-latest')).toBe('anthropic/claude-sonnet-4.5');
    expect(pickRoomModel(session, undefined)).toBe('anthropic/claude-sonnet-4.5');
  });
});

describe('session refresh while sending is blocked', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => participantSession({}, budget({ remaining: 0, blockedBy: 'person' })),
    }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    classroomStore.set(null);
  });

  it('polls every 20 s and on focus or visibility while blocked, and stops when unblocked', async () => {
    const { rerender, unmount } = renderHook(({ blocked }) => useRefreshWhileBlocked(blocked), {
      initialProps: { blocked: true },
    });

    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(SEND_BLOCK_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/classroom/me', expect.anything());

    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    rerender({ blocked: false });
    await vi.advanceTimersByTimeAsync(SEND_BLOCK_POLL_MS * 3);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    rerender({ blocked: true });
    unmount();
    await vi.advanceTimersByTimeAsync(SEND_BLOCK_POLL_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not poll when sending is allowed', async () => {
    renderHook(() => useRefreshWhileBlocked(false));
    await vi.advanceTimersByTimeAsync(SEND_BLOCK_POLL_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refreshes right after Stop and once more shortly after', async () => {
    classroomStore.set(participantSession());

    refreshAfterAbort();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(ABORT_REFRESH_DELAY_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does nothing after Stop outside participant mode', async () => {
    refreshAfterAbort();
    await vi.advanceTimersByTimeAsync(ABORT_REFRESH_DELAY_MS);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
