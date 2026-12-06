import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomForm } from './RoomForm';
import { AdminApiError } from './api';
import { emptyRoomForm, type RoomFormValues } from './room-form';
import { setLocale } from '~/lib/i18n';

const MODELS = [
  { id: 'anthropic/claude-sonnet-4.5', name: 'Claude Sonnet 4.5', inputPerMTok: 3, outputPerMTok: 15 },
  { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', inputPerMTok: 0.3, outputPerMTok: 2.5 },
  { id: 'openai/gpt-5-mini', name: 'GPT-5 mini', inputPerMTok: 0.25, outputPerMTok: 2 },
  { id: 'openai/gpt-5', name: 'GPT-5', inputPerMTok: 1.25, outputPerMTok: 10 },
];

function mockModels(response: () => Response = () => Response.json({ models: MODELS })) {
  const fetchMock = vi.fn(async () => response());
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function checkboxFor(name: string) {
  const label = screen.getByText(name, { selector: 'span' }).closest('label');
  const input = label?.querySelector('input[type="checkbox"]');

  if (!input) {
    throw new Error(`No checkbox for ${name}`);
  }

  return input as HTMLInputElement;
}

function renderForm(onSubmit = vi.fn(async (_values: RoomFormValues) => undefined), initial = emptyRoomForm()) {
  render(<RoomForm mode="create" initial={initial} submitLabel="Raum anlegen" onSubmit={onSubmit} />);
  return onSubmit;
}

describe('RoomForm', () => {
  beforeEach(() => setLocale('de'));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows German validation messages and does not submit', async () => {
    mockModels();

    const onSubmit = renderForm();
    await screen.findByText('Claude Sonnet 4.5');

    fireEvent.change(screen.getByLabelText('Gesamtbudget'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Budget pro Person'), { target: { value: 'abc' } });
    fireEvent.change(screen.getByLabelText('Enddatum'), { target: { value: '2020-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Raum anlegen' }));

    expect(await screen.findByText('Bitte gib einen Raumnamen ein (1 bis 80 Zeichen).')).toBeInTheDocument();
    expect(screen.getByText('Das Gesamtbudget muss größer als 0 sein.')).toBeInTheDocument();
    expect(screen.getByText('Das Budget pro Person muss größer als 0 sein.')).toBeInTheDocument();
    expect(screen.getByText('Bitte wähl 1 bis 3 Modelle aus.')).toBeInTheDocument();
    expect(screen.getByText('Bitte wähl ein Enddatum in der Zukunft.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a person budget above the total and a too short own password', async () => {
    mockModels();
    renderForm();
    await screen.findByText('Claude Sonnet 4.5');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Code Night' } });
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'ab' } });
    fireEvent.change(screen.getByLabelText('Budget pro Person'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Raum anlegen' }));

    expect(
      await screen.findByText('Das Budget pro Person darf nicht größer als das Gesamtbudget sein.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Das Passwort muss 4 bis 64 Zeichen haben.')).toBeInTheDocument();
  });

  it('clears a field error when the field changes', async () => {
    mockModels();
    renderForm();
    await screen.findByText('Claude Sonnet 4.5');

    fireEvent.click(screen.getByRole('button', { name: 'Raum anlegen' }));
    expect(await screen.findByText('Bitte gib einen Raumnamen ein (1 bis 80 Zeichen).')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'A' } });
    expect(screen.queryByText('Bitte gib einen Raumnamen ein (1 bis 80 Zeichen).')).not.toBeInTheDocument();
  });

  it('allows at most 3 models with prices, a default and a description, then submits', async () => {
    mockModels();

    const onSubmit = renderForm();
    await screen.findByText('Claude Sonnet 4.5');

    expect(screen.getAllByText('Eingabe 3,00 $ · Ausgabe 15,00 $ pro 1 Mio. Tokens').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Code Night' } });

    for (const name of ['Claude Sonnet 4.5', 'Gemini 2.5 Flash', 'GPT-5 mini']) {
      fireEvent.click(checkboxFor(name));
    }

    expect(checkboxFor('GPT-5')).toBeDisabled();
    expect(screen.getByText('3 Modelle gewählt. Entferne eines, um zu tauschen.')).toBeInTheDocument();

    fireEvent.change(screen.getAllByLabelText('Kurze Beschreibung für Teilnehmende')[1], {
      target: { value: 'schnell und günstig' },
    });
    fireEvent.click(screen.getAllByRole('radio', { name: 'Standard' })[2]);
    fireEvent.click(screen.getByRole('button', { name: 'Raum anlegen' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const values = onSubmit.mock.calls[0][0];
    expect(values.models.map((model) => model.id)).toEqual([
      'anthropic/claude-sonnet-4.5',
      'google/gemini-2.5-flash',
      'openai/gpt-5-mini',
    ]);
    expect(values.models[1].description).toBe('schnell und günstig');
    expect(values.defaultModel).toBe('openai/gpt-5-mini');
  });

  it('shows a server error next to its field', async () => {
    mockModels();

    const onSubmit = renderForm(
      vi.fn(async () => {
        throw new AdminApiError(400, 'invalid_input', 'Bitte wähl ein Enddatum in der Zukunft.', 'endsAt');
      }),
      {
        ...emptyRoomForm(),
        name: 'Code Night',
        models: [{ id: 'openai/gpt-5-mini', label: 'GPT-5 mini', description: '' }],
        defaultModel: 'openai/gpt-5-mini',
        endsAt: '2999-01-01T10:00',
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Raum anlegen' }));

    expect(await screen.findByText('Bitte wähl ein Enddatum in der Zukunft.')).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Enddatum')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the model list error with a retry', async () => {
    const fetchMock = mockModels(() =>
      Response.json(
        {
          error: true,
          code: 'models_unavailable',
          message: 'Die Modellliste ist gerade nicht erreichbar.',
          statusCode: 503,
        },
        { status: 503 },
      ),
    );
    renderForm();

    expect(await screen.findByText('Die Modellliste ist gerade nicht erreichbar.')).toBeInTheDocument();

    fetchMock.mockImplementation(async () => Response.json({ models: MODELS }));
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));

    expect(await screen.findByText('Claude Sonnet 4.5')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/classroom/admin/models?refresh=1', expect.anything());
  });
});
