import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttachmentMenu } from './AttachmentMenu';
import { McpTools } from './MCPTools';
import ConnectorsTab from '~/components/@settings/tabs/connectors/ConnectorsTab';
import { participantSession } from '~/components/classroom/participant/test-fixtures';
import { classroomStore } from '~/lib/classroom/store';
import { useMCPStore } from '~/lib/stores/mcp';

/*
 * Code-Raum: the MCP parts of the UI are hidden in classroom mode, while the
 * deploy and source connectors (FR-16) stay available.
 */

const fetchMock = vi.fn<typeof fetch>(async () => Response.json({}));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  useMCPStore.setState({ isInitialized: true });
});

afterEach(() => {
  classroomStore.set(null);
  vi.unstubAllGlobals();
});

function renderMenu() {
  render(
    <AttachmentMenu
      onAttachFile={vi.fn()}
      connectors={[]}
      onConnectorEnabledChange={vi.fn()}
      onEnhancePrompt={vi.fn()}
      onOpenDesignDialog={vi.fn()}
      onOpenMcpTools={vi.fn()}
      mcpToolsInitialized
      webSearchEnabled
      onWebSearchEnabledChange={vi.fn()}
    />,
  );

  const trigger = screen.getByRole('button');
  fireEvent.keyDown(trigger, { key: 'Enter' });
}

describe('attachment menu', () => {
  it('offers MCP tools outside classroom mode', () => {
    renderMenu();
    expect(screen.getByText(/MCP/)).toBeInTheDocument();
  });

  it('hides MCP tools in classroom mode', () => {
    classroomStore.set(participantSession());
    renderMenu();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText(/MCP/)).not.toBeInTheDocument();
  });
});

describe('MCP tools dialog', () => {
  it('renders nothing in classroom mode', () => {
    classroomStore.set({ mode: 'admin' });

    const { container } = render(<McpTools open onOpenChange={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('connectors tab', () => {
  it('keeps deploy and source connectors but drops Browser Use Cloud in classroom mode', async () => {
    classroomStore.set(participantSession());

    await act(async () => {
      render(<ConnectorsTab />);
    });

    for (const name of ['GitHub', 'GitLab', 'Vercel', 'Netlify', 'Supabase']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }

    expect(screen.queryByRole('heading', { name: 'Browser Use Cloud' })).not.toBeInTheDocument();
  });

  it('lists Browser Use Cloud outside classroom mode', async () => {
    await act(async () => {
      render(<ConnectorsTab />);
    });

    expect(screen.getByRole('heading', { name: 'Browser Use Cloud' })).toBeInTheDocument();
  });
});
