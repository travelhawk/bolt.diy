import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { budget, participantSession } from './test-fixtures';
import ChatAlert from '~/components/chat/ChatAlert';
import { autoFixAttemptsStore, resetAutoFixAttempts } from '~/lib/classroom/auto-fix';
import { classroomStore } from '~/lib/classroom/store';
import { localeStore } from '~/lib/i18n';
import { streamingState } from '~/lib/stores/streaming';
import type { ActionAlert } from '~/types/actions';

function previewError(content: string): ActionAlert {
  return { type: 'error', title: 'Preview Error', description: content, content, source: 'preview' };
}

function setup(alert: ActionAlert) {
  const postMessage = vi.fn();
  const view = render(<ChatAlert alert={alert} clearAlert={vi.fn()} postMessage={postMessage} />);

  const show = (next: ActionAlert) =>
    view.rerender(<ChatAlert alert={next} clearAlert={vi.fn()} postMessage={postMessage} />);

  return { postMessage, show };
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  localeStore.set('de');
  classroomStore.set(participantSession());
});

afterEach(() => {
  vi.useRealTimers();
  classroomStore.set(null);
  streamingState.set(false);
  resetAutoFixAttempts();
});

describe('automatic error fix (FR-20)', () => {
  it('sends the fix request after 5 s, at most twice in a row until the person writes again', () => {
    const { postMessage, show } = setup(previewError('ReferenceError: a'));

    expect(screen.getByText('Wird in 5 s automatisch behoben.')).toBeInTheDocument();
    wait(4_000);
    expect(screen.getByText('Wird in 1 s automatisch behoben.')).toBeInTheDocument();
    expect(postMessage).not.toHaveBeenCalled();
    wait(1_000);
    expect(postMessage).toHaveBeenCalledOnce();
    expect(postMessage.mock.calls[0][0]).toContain('Behebe diesen Fehler in der Vorschau');
    expect(postMessage.mock.calls[0][0]).toContain('ReferenceError: a');

    show(previewError('ReferenceError: b'));
    wait(5_000);
    expect(postMessage).toHaveBeenCalledTimes(2);

    show(previewError('ReferenceError: c'));
    wait(10_000);
    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'KI fragen' })).toBeInTheDocument();

    act(() => resetAutoFixAttempts());
    wait(5_000);
    expect(postMessage).toHaveBeenCalledTimes(3);
    expect(postMessage.mock.calls[2][0]).toContain('ReferenceError: c');
  });

  it('sends nothing after "Abbrechen" and shows the normal hint', () => {
    const { postMessage } = setup(previewError('ReferenceError: a'));

    wait(2_000);
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    wait(10_000);

    expect(postMessage).not.toHaveBeenCalled();
    expect(autoFixAttemptsStore.get()).toBe(0);
    expect(screen.getByRole('button', { name: 'KI fragen' })).toBeInTheDocument();
  });

  it('waits while the AI is answering and counts down once it is done', () => {
    act(() => streamingState.set(true));

    const { postMessage } = setup(previewError('ReferenceError: a'));

    wait(10_000);
    expect(postMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Abbrechen' })).not.toBeInTheDocument();

    act(() => streamingState.set(false));
    wait(5_000);
    expect(postMessage).toHaveBeenCalledOnce();
  });

  it('never sends with a used-up budget or outside participant mode', () => {
    classroomStore.set(participantSession({}, budget({ remaining: 0 })));

    const { postMessage } = setup(previewError('ReferenceError: a'));

    wait(10_000);
    expect(postMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Abbrechen' })).not.toBeInTheDocument();

    act(() => classroomStore.set(null));
    wait(10_000);
    expect(postMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'KI fragen' })).toBeInTheDocument();
  });
});
