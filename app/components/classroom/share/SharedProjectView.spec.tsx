import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassroomMe, SharedProject } from '~/lib/classroom/types';

const mocks = vi.hoisted(() => ({
  fetchSharedProject: vi.fn(),
  remixSharedProject: vi.fn(),
  classroom: null as unknown,
  db: {} as unknown,
  assign: vi.fn(),
}));

vi.mock('./share-api', () => ({ fetchSharedProject: mocks.fetchSharedProject }));
vi.mock('./remix', () => ({ remixSharedProject: mocks.remixSharedProject }));
vi.mock('./useSharedProjectRuntime', () => ({
  useSharedProjectRuntime: () => ({ phase: 'installing', log: ['added 12 packages'] }),
}));
vi.mock('./zip', () => ({ downloadShareZip: vi.fn() }));
vi.mock('~/lib/classroom/hooks', () => ({ useClassroom: () => mocks.classroom }));
vi.mock('~/lib/persistence', () => ({
  get db() {
    return mocks.db;
  },
}));
vi.mock('~/components/workbench/EditorPanel', () => ({ EditorPanel: () => <div data-testid="editor" /> }));
vi.mock('~/components/workbench/Preview', () => ({ Preview: () => <div data-testid="preview" /> }));
vi.mock('~/lib/stores/workbench', async () => {
  const { atom: createAtom, map } = await import('nanostores');

  return {
    workbenchStore: {
      previews: createAtom([]),
      files: map({}),
      selectedFile: createAtom(undefined),
      currentDocument: createAtom(undefined),
      setSelectedFile: vi.fn(),
    },
  };
});

const { SharedProjectView } = await import('./SharedProjectView.client');

const project: SharedProject = {
  id: 'share1234567',
  title: 'Wetter-App',
  createdAt: Date.UTC(2026, 11, 6, 13, 0),
  authorName: 'Anna',
  roomSlug: 'raum-1',
  files: { 'index.html': { content: '<h1>Hi</h1>', isBinary: false } },
};

const participant = (slug: string): ClassroomMe => ({
  mode: 'participant',
  room: { id: 'r', slug, name: 'Raum', models: [], defaultModel: 'm', endsAt: 0, status: 'active' },
  participant: { id: 'p', name: 'Ben' },
  budget: {} as never,
  isAdmin: false,
});

describe('SharedProjectView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.classroom = null;
    mocks.db = {};
    mocks.fetchSharedProject.mockResolvedValue({ ok: true, project });
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, assign: mocks.assign },
    });
  });

  it('shows title, author, status line and a join link for visitors without a session', async () => {
    render(<SharedProjectView id="share1234567" present={false} />);

    expect(await screen.findByRole('heading', { name: 'Wetter-App' })).toBeInTheDocument();
    expect(screen.getByText(/von Anna/)).toBeInTheDocument();
    expect(screen.getByText('Pakete werden installiert…')).toBeInTheDocument();
    expect(screen.getAllByText('added 12 packages').length).toBeGreaterThan(0);
    expect(screen.getByTestId('editor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remix' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Beitreten, um zu remixen' })).toHaveAttribute(
      'href',
      '/r/raum-1?next=%2Fs%2Fshare1234567',
    );
  });

  it('offers remix only to participants of the same room and opens the copy', async () => {
    mocks.classroom = participant('raum-1');
    mocks.remixSharedProject.mockResolvedValue('42');
    render(<SharedProjectView id="share1234567" present={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remix' }));

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('/chat/42'));
    expect(mocks.remixSharedProject).toHaveBeenCalledWith(mocks.db, project);
  });

  it('shows the join link to participants of another room', async () => {
    mocks.classroom = participant('anderer-raum');
    render(<SharedProjectView id="share1234567" present={false} />);

    expect(await screen.findByRole('link', { name: 'Beitreten, um zu remixen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remix' })).not.toBeInTheDocument();
  });

  it('hides the header in present mode', async () => {
    render(<SharedProjectView id="share1234567" present />);

    expect(await screen.findByTestId('editor')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Wetter-App' })).not.toBeInTheDocument();
  });

  it('shows a German not-found page', async () => {
    mocks.fetchSharedProject.mockResolvedValue({ ok: false, status: 404, code: 'share_not_found', message: '' });
    render(<SharedProjectView id="gone12345678" present={false} />);

    expect(await screen.findByText('Geteiltes Projekt nicht gefunden.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zur Startseite' })).toHaveAttribute('href', '/');
  });

  it('shows an error with retry', async () => {
    mocks.fetchSharedProject
      .mockResolvedValueOnce({ ok: false, status: 500, code: 'unknown', message: 'Bitte lade die Seite neu.' })
      .mockResolvedValueOnce({ ok: true, project });
    render(<SharedProjectView id="share1234567" present={false} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte lade die Seite neu.');
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('heading', { name: 'Wetter-App' })).toBeInTheDocument();
  });
});
