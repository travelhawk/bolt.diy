import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareDialog, type ShareDialogProps } from './ShareDialog';
import type { CollectedShareFiles } from './collect-files';
import type { postShare } from './share-api';

const collected: CollectedShareFiles = {
  files: { 'index.html': { content: '<h1>Hi</h1>', isBinary: false } },
  sizeBytes: 21,
  fileCount: 1,
};

function setup(
  share: typeof postShare,
  collectFiles = vi.fn(async () => collected),
  extra: Partial<ShareDialogProps> = {},
) {
  const onOpenChange = vi.fn();

  render(
    <ShareDialog
      open
      onOpenChange={onOpenChange}
      defaultTitle="Meine App"
      collectFiles={collectFiles}
      share={share}
      {...extra}
    />,
  );

  return { onOpenChange, collectFiles };
}

const TASKS = [
  { id: 't-3', title: 'Quiz bauen' },
  { id: 't-2', title: 'Wetter-App' },
];

describe('ShareDialog', () => {
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
  });

  it('shows the public notice and the editable title before sharing', () => {
    const share = vi.fn();
    setup(share);

    expect(screen.getByText('Wird öffentlich per Link sichtbar.')).toBeInTheDocument();
    expect(screen.getByLabelText('Titel')).toHaveValue('Meine App');
    expect(share).not.toHaveBeenCalled();
  });

  it('shares with the edited title, shows a loading state and then the link with copy', async () => {
    let resolveShare!: (value: { ok: true; id: string; url: string; taskId: string | null }) => void;

    const share = vi.fn(
      () =>
        new Promise<{ ok: true; id: string; url: string; taskId: string | null }>((resolve) => {
          resolveShare = resolve;
        }),
    );
    setup(share);

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Wetter-App' } });
    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    expect(await screen.findByRole('button', { name: /Wird geteilt/ })).toBeDisabled();
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Wetter-App', files: collected.files }));

    resolveShare({ ok: true, id: 'abc', url: 'https://kurs.example/s/abc', taskId: null });

    expect(await screen.findByDisplayValue('https://kurs.example/s/abc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kopieren' }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://kurs.example/s/abc');
    expect(await screen.findByRole('button', { name: 'Kopiert' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Öffnen' })).toHaveAttribute('href', 'https://kurs.example/s/abc');
  });

  it('shows the server message when the project is too large and allows a retry', async () => {
    const share = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 413,
        code: 'too_large',
        message: 'Das Projekt ist zu groß zum Teilen (max. 10 MB).',
      })
      .mockResolvedValueOnce({ ok: true, id: 'x', url: 'https://kurs.example/s/x' });
    setup(share);

    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Das Projekt ist zu groß zum Teilen (max. 10 MB).');

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    expect(await screen.findByDisplayValue('https://kurs.example/s/x')).toBeInTheDocument();
  });

  it('shows the room-closed message', async () => {
    const share = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      code: 'room_closed',
      message: 'Teilen geht nur, solange der Raum offen ist.',
    });
    setup(share);

    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Teilen geht nur, solange der Raum offen ist.');
  });

  it('does not call the server for an empty project', async () => {
    const share = vi.fn();
    setup(
      share,
      vi.fn(async () => ({ files: {}, sizeBytes: 0, fileCount: 0 })),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Das Projekt hat keine Dateien zum Teilen.');
    expect(share).not.toHaveBeenCalled();
  });

  it('shows no task choice when the room has no released tasks', () => {
    setup(vi.fn());

    expect(screen.queryByLabelText('Aufgabe')).not.toBeInTheDocument();
  });

  it('preselects the task last taken over and sends it with the share (FR-17)', async () => {
    const share = vi.fn(async () => ({
      ok: true as const,
      id: 'abc',
      url: 'https://kurs.example/s/abc',
      taskId: 't-2',
    }));
    setup(share, undefined, { tasks: TASKS, initialTaskId: 't-2' });

    const select = screen.getByLabelText('Aufgabe');
    expect(select).toHaveValue('t-2');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Quiz bauen',
      'Wetter-App',
      'Ohne Aufgabe',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ taskId: 't-2' })));
    expect(await screen.findByText('Aufgabe: Wetter-App')).toBeInTheDocument();
  });

  it('lets the person change the task to "Ohne Aufgabe"', async () => {
    const share = vi.fn(async () => ({
      ok: true as const,
      id: 'abc',
      url: 'https://kurs.example/s/abc',
      taskId: null,
    }));
    setup(share, undefined, { tasks: TASKS, initialTaskId: 't-2' });

    fireEvent.change(screen.getByLabelText('Aufgabe'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));

    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ taskId: null })));
    expect(await screen.findByText('Aufgabe: Ohne Aufgabe')).toBeInTheDocument();
  });

  it('falls back to "Ohne Aufgabe" when the chosen task is withdrawn while the dialog is open', async () => {
    const share = vi.fn(async () => ({
      ok: true as const,
      id: 'abc',
      url: 'https://kurs.example/s/abc',
      taskId: null,
    }));

    const props: ShareDialogProps = {
      open: true,
      onOpenChange: vi.fn(),
      defaultTitle: 'Meine App',
      collectFiles: vi.fn(async () => collected),
      share,
      tasks: TASKS,
      initialTaskId: null,
    };

    const { rerender } = render(<ShareDialog {...props} />);

    fireEvent.change(screen.getByLabelText('Aufgabe'), { target: { value: 't-2' } });
    expect(screen.getByLabelText('Aufgabe')).toHaveValue('t-2');

    // The next poll no longer lists t-2 (withdrawn by the leader).
    rerender(<ShareDialog {...props} tasks={[TASKS[0]]} />);
    expect(screen.getByLabelText('Aufgabe')).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: 'Öffentlich teilen' }));
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ taskId: null })));
  });

  it('starts with "Ohne Aufgabe" when no task was taken over', () => {
    setup(vi.fn(), undefined, { tasks: TASKS, initialTaskId: null });

    expect(screen.getByLabelText('Aufgabe')).toHaveValue('');
  });

  it('closes on cancel', () => {
    const { onOpenChange } = setup(vi.fn());

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
