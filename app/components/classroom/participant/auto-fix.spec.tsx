import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { budget, participantSession } from './test-fixtures';
import ChatAlert from '~/components/chat/ChatAlert';
import { autoFixAttemptsStore, resetAutoFixAttempts } from '~/lib/classroom/auto-fix';
import { classroomStore } from '~/lib/classroom/store';
import { localeStore } from '~/lib/i18n';
import { chatId } from '~/lib/persistence/useChatHistory';
import { streamingState } from '~/lib/stores/streaming';
import { addTerminalContext, terminalContextAttachments } from '~/lib/stores/terminalContext';
import type { ActionAlert } from '~/types/actions';

function previewError(content: string): ActionAlert {
  return { type: 'error', title: 'Preview Error', description: content, content, source: 'preview' };
}

function setup(alert: ActionAlert, hasDraft = false) {
  const postMessage = vi.fn();
  const view = render(<ChatAlert alert={alert} clearAlert={vi.fn()} postMessage={postMessage} hasDraft={hasDraft} />);

  const show = (next: ActionAlert, nextHasDraft = hasDraft) =>
    view.rerender(<ChatAlert alert={next} clearAlert={vi.fn()} postMessage={postMessage} hasDraft={nextHasDraft} />);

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
  terminalContextAttachments.set([]);
  resetAutoFixAttempts();
  chatId.set(undefined);
  sessionStorage.clear();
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
    const { postMessage, show } = setup(previewError('ReferenceError: a'));

    wait(2_000);
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    wait(10_000);

    // The same error coming back (a new alert object) stays cancelled.
    show(previewError('ReferenceError: a'));
    wait(10_000);

    expect(postMessage).not.toHaveBeenCalled();
    expect(autoFixAttemptsStore.get()).toBe(0);
    expect(screen.getByRole('button', { name: 'KI fragen' })).toBeInTheDocument();
  });

  it('keeps counting down while the same error repeats every second', () => {
    const { postMessage, show } = setup(previewError('ReferenceError: tick'));

    for (let second = 0; second < 4; second++) {
      wait(1_000);
      show(previewError('ReferenceError: tick'));
    }

    wait(1_000);
    expect(postMessage).toHaveBeenCalledOnce();
  });

  it('waits while the person has a draft, so nothing of it is sent or cleared', () => {
    const { postMessage, show } = setup(previewError('ReferenceError: a'), true);

    wait(10_000);
    expect(postMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'KI fragen' })).toBeInTheDocument();

    act(() => addTerminalContext({ terminalName: 'Terminal', kind: 'selection', text: 'npm ERR!' }));
    show(previewError('ReferenceError: a'), false);
    wait(10_000);
    expect(postMessage).not.toHaveBeenCalled();

    act(() => terminalContextAttachments.set([]));
    wait(5_000);
    expect(postMessage).toHaveBeenCalledOnce();
  });

  it('keeps the attempt count of a chat across a reload', () => {
    act(() => chatId.set('chat-1'));

    const { postMessage, show } = setup(previewError('ReferenceError: a'));

    wait(5_000);
    show(previewError('ReferenceError: b'));
    wait(5_000);
    expect(postMessage).toHaveBeenCalledTimes(2);

    // A reload starts with a fresh in-memory count; the chat id loads it again.
    act(() => {
      autoFixAttemptsStore.set(0);
      chatId.set(undefined);
      chatId.set('chat-1');
    });
    show(previewError('ReferenceError: c'));
    wait(10_000);
    expect(postMessage).toHaveBeenCalledTimes(2);

    act(() => chatId.set('chat-2'));
    wait(5_000);
    expect(postMessage).toHaveBeenCalledTimes(3);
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
