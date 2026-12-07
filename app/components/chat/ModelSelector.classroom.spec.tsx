import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ModelSelector } from './ModelSelector';
import { toClassroomModelList, toClassroomProvider } from '~/components/classroom/participant/classroom-chat';
import { participantSession } from '~/components/classroom/participant/test-fixtures';
import { classroomStore } from '~/lib/classroom/store';
import type { ProviderInfo } from '~/types/model';

const openRouter: ProviderInfo = { name: 'OpenRouter', staticModels: [] };

beforeEach(() => classroomStore.set(null));
afterEach(() => classroomStore.set(null));

it('shows the provider combobox outside classroom mode', () => {
  render(
    <ModelSelector
      model="openrouter/free"
      provider={openRouter}
      providerList={[openRouter]}
      modelList={[{ name: 'openrouter/free', label: 'Free', provider: 'OpenRouter', maxTokenAllowed: 8000 }]}
      apiKeys={{}}
    />,
  );

  expect(screen.getAllByRole('combobox')).toHaveLength(2);
  expect(screen.getByText('OpenRouter')).toBeVisible();
});

it('hides the provider combobox and the free-models toggle for participants and shows descriptions', () => {
  const session = participantSession();
  classroomStore.set(session);

  const provider = toClassroomProvider(session);
  const setModel = vi.fn();

  render(
    <ModelSelector
      model="anthropic/claude-sonnet-4.5"
      setModel={setModel}
      provider={provider}
      providerList={[provider]}
      modelList={toClassroomModelList(session)}
      apiKeys={{}}
    />,
  );

  // Only the model combobox is left; the provider one is not visible or reachable.
  const comboboxes = screen.getAllByRole('combobox');
  expect(comboboxes).toHaveLength(1);
  expect(comboboxes[0]).toHaveAttribute('aria-controls', 'model-listbox');
  expect(screen.queryByText('CodeRaum')).not.toBeVisible();

  // Selected model with its description.
  expect(comboboxes[0]).toHaveTextContent('Claude Sonnet');
  expect(comboboxes[0]).toHaveTextContent('stark');

  fireEvent.click(comboboxes[0]);

  expect(screen.queryByText('Free models only')).not.toBeInTheDocument();
  expect(screen.getAllByRole('option')).toHaveLength(2);
  expect(screen.getByText('schnell und günstig')).toBeInTheDocument();
  expect(screen.queryByText(/tokens/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByText('Gemini Flash'));
  expect(setModel).toHaveBeenCalledWith('google/gemini-flash');
});
