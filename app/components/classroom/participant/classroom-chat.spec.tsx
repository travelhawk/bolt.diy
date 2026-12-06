import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { mapClassroomError, pickRoomModel, toClassroomModelList, toClassroomProvider } from './classroom-chat';
import { participantSession } from './test-fixtures';
import LlmErrorAlert from '~/components/chat/LLMApiAlert';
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
