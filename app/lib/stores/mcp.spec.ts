import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isMcpDisabled, useMCPStore } from './mcp';
import { participantSession } from '~/components/classroom/participant/test-fixtures';
import { classroomStore } from '~/lib/classroom/store';

/*
 * Code-Raum: in classroom mode the browser never pushes an MCP config to the
 * server (the server's MCP service is shared by everyone).
 */

const SAVED = {
  mcpConfig: { mcpServers: { local: { type: 'stdio', command: 'sh' } } },
  maxLLMSteps: 5,
  webSearchEnabled: true,
  connectorEnabled: { github: true },
  toolEnabled: {},
};

const fetchMock = vi.fn<typeof fetch>();
const initialState = useMCPStore.getState();

beforeEach(() => {
  useMCPStore.setState(initialState, true);
  localStorage.clear();
  localStorage.setItem('mcp_settings', JSON.stringify(SAVED));
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  classroomStore.set(null);
  vi.unstubAllGlobals();
});

describe('MCP store in classroom mode', () => {
  it('loads saved settings without calling the server', async () => {
    classroomStore.set(participantSession());

    await useMCPStore.getState().initialize();

    expect(isMcpDisabled()).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(useMCPStore.getState().isInitialized).toBe(true);
    expect(useMCPStore.getState().settings.connectorEnabled.github).toBe(true);
    expect(useMCPStore.getState().serverTools).toEqual({});
  });

  it('decides after the root layout filled the classroom store', async () => {
    const pending = useMCPStore.getState().initialize();
    classroomStore.set({ mode: 'anonymous' });
    await pending;

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not push settings or check servers', async () => {
    classroomStore.set({ mode: 'admin' });

    await useMCPStore
      .getState()
      .updateSettings({ ...useMCPStore.getState().settings, mcpConfig: SAVED.mcpConfig } as never);
    await useMCPStore.getState().checkServersAvailabilities();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useMCPStore.getState().serverTools).toEqual({});
  });
});

describe('MCP store outside classroom mode', () => {
  it('syncs the saved config with the server', async () => {
    fetchMock.mockResolvedValue(Response.json({}));

    await useMCPStore.getState().initialize();

    expect(fetchMock).toHaveBeenCalledWith('/api/mcp-update-config', expect.objectContaining({ method: 'POST' }));
  });

  it('treats a 404 from the server as "no MCP" instead of an error', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: true }, { status: 404 }));

    await useMCPStore.getState().initialize();

    expect(useMCPStore.getState().error).toBeNull();
    expect(useMCPStore.getState().serverTools).toEqual({});
  });
});
