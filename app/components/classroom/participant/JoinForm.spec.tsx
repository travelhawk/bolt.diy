import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JoinForm, nextPathAfterJoin } from './JoinForm';
import { JoinPage } from './ParticipantPages';
import { joinErrorFromResponse } from './join';
import { participantSession } from './test-fixtures';
import { localeStore } from '~/lib/i18n';

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function fill(password: string, name: string) {
  fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Dein Name'), { target: { value: name } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Beitreten' }));
  });
}

describe('JoinForm', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    localeStore.set('de');
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates password and name before sending', async () => {
    render(<JoinForm slug="code-night" onJoined={vi.fn()} />);

    fill('', 'Anna');
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Bitte gib das Passwort des Raums ein.');
    expect(screen.getByLabelText('Passwort')).toHaveFocus();

    fill('kiwi-7-mond', '   ');
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('Bitte gib einen Namen mit 1 bis 40 Zeichen ein.');

    fill('kiwi-7-mond', 'x'.repeat(41));
    await submit();
    expect(screen.getByRole('alert')).toHaveTextContent('1 bis 40 Zeichen');
    expect(screen.getByLabelText('Dein Name')).toHaveFocus();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a name with exactly 40 characters (also umlauts and emoji count as one)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, roomName: 'Code Night', participantName: 'x' }));

    const onJoined = vi.fn();
    render(<JoinForm slug="code-night" onJoined={onJoined} />);

    fill('kiwi-7-mond', `${'ä'.repeat(38)}😀😀`);
    await submit();

    await waitFor(() => expect(onJoined).toHaveBeenCalledTimes(1));
  });

  it('sends trimmed values and calls onJoined after success', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, roomName: 'Code Night', participantName: 'Anna B' }));

    const onJoined = vi.fn();
    render(<JoinForm slug="code-night" onJoined={onJoined} />);

    fill('  kiwi-7-mond ', '  Anna   B ');
    await submit();

    await waitFor(() => expect(onJoined).toHaveBeenCalledWith({ roomName: 'Code Night', participantName: 'Anna B' }));

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/classroom/join');
    expect(JSON.parse(String(init.body))).toEqual({ slug: 'code-night', password: 'kiwi-7-mond', name: 'Anna B' });
    expect(localStorage.getItem('coderaum_name')).toBe('Anna B');
  });

  it.each([
    [401, { code: 'wrong_password' }, {}, 'Passwort falsch. Bitte prüf es und versuch es noch einmal.'],
    [403, { code: 'room_closed' }, {}, 'Der Raum ist geschlossen. Frag die Leitung nach einem neuen Link.'],
    [404, { code: 'room_not_found' }, {}, 'Raum nicht gefunden. Bitte prüf den Link.'],
    [
      429,
      { code: 'rate_limited' },
      { 'Retry-After': '170' },
      'Zu viele Fehlversuche. Bitte warte 3 Min. und versuch es dann noch einmal.',
    ],
    [500, { code: 'internal_error' }, {}, 'Etwas ist schiefgelaufen. Bitte versuch es noch einmal.'],
  ])('shows the German error for HTTP %s', async (status, body, headers, message) => {
    fetchMock.mockResolvedValue(jsonResponse(status, { error: true, statusCode: status, ...body }, headers));

    const onJoined = vi.fn();
    render(<JoinForm slug="code-night" onJoined={onJoined} />);

    fill('wrong', 'Anna');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onJoined).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Beitreten' })).toBeEnabled();
  });

  it('shows a connection hint when the request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<JoinForm slug="code-night" onJoined={vi.fn()} />);

    fill('kiwi-7-mond', 'Anna');
    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Keine Verbindung zum Server.');
  });

  it('prefills the last used name', () => {
    localStorage.setItem('coderaum_name', 'Ben');
    render(<JoinForm slug="code-night" onJoined={vi.fn()} />);

    expect(screen.getByLabelText('Dein Name')).toHaveValue('Ben');
  });
});

describe('joinErrorFromResponse', () => {
  it('uses the server message for invalid names (e.g. reserved names)', () => {
    expect(
      joinErrorFromResponse(400, { code: 'invalid_name', message: 'Dieser Name ist reserviert.' }, null),
    ).toMatchObject({ code: 'invalid_name', field: 'name', message: 'Dieser Name ist reserviert.' });
  });

  it('falls back to the server message when Retry-After is missing', () => {
    expect(joinErrorFromResponse(429, { code: 'rate_limited', message: 'Bitte warte 5 Min.' }, null).message).toBe(
      'Bitte warte 5 Min.',
    );
  });
});

describe('JoinPage', () => {
  beforeEach(() => localeStore.set('de'));

  it('shows the room name, the form and a hint for unsupported browsers', () => {
    render(<JoinPage data={{ slug: 'code-night', room: { state: 'open', name: 'Code Night' } }} session={null} />);

    expect(screen.getByRole('heading', { name: 'Code Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Beitreten' })).toBeInTheDocument();

    // jsdom is neither cross-origin isolated nor Chromium.
    expect(screen.getByTestId('browser-hint')).toHaveTextContent('Dieser Browser kann die Vorschau nicht ausführen.');
  });

  it('offers to continue when already joined to this room', () => {
    render(
      <JoinPage
        data={{ slug: 'code-night', room: { state: 'open', name: 'Code Night' } }}
        session={participantSession()}
      />,
    );

    expect(screen.getByText('Du bist schon in diesem Raum als Anna.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Weiter zum Editor' })).toHaveAttribute('href', '/');
  });

  it.each([
    [{ state: 'not_found' } as const, 'Raum nicht gefunden'],
    [{ state: 'closed', name: 'Code Night' } as const, 'Der Raum ist geschlossen.'],
    [{ state: 'error' } as const, 'Etwas ist schiefgelaufen'],
  ])('shows no form for room state %o', (room, text) => {
    render(<JoinPage data={{ slug: 'x', room }} session={null} />);

    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: 'Beitreten' })).not.toBeInTheDocument();
  });
});

describe('nextPathAfterJoin', () => {
  it('returns to a shared project, and to the editor for anything else', () => {
    expect(nextPathAfterJoin('?next=%2Fs%2Fabc_DEF-123')).toBe('/s/abc_DEF-123');
    expect(nextPathAfterJoin('')).toBe('/');
    expect(nextPathAfterJoin('?next=https://evil.example/s/x')).toBe('/');
    expect(nextPathAfterJoin('?next=//evil.example')).toBe('/');
    expect(nextPathAfterJoin('?next=/admin')).toBe('/');
  });
});
