import { RouterContextProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chat from './api.chat';
import {
  jsonRequest,
  MODEL_A,
  participantCookie,
  setupRoom,
  streamingModel,
  textParts,
} from '~/lib/.server/classroom/ai/test-helpers';
import { useClassroomTestEnv } from '~/lib/.server/classroom/test-helpers';
import { MCPService } from '~/lib/services/mcpService';

/*
 * Code-Raum: /api/chat must not attach or run MCP tools in classroom mode.
 * The service methods are spied to return a tool anyway, so this checks the
 * route itself, not only the service's own guard.
 */

const { createBackendModel } = vi.hoisted(() => ({ createBackendModel: vi.fn() }));

vi.mock('~/lib/.server/classroom/ai/backend', () => ({ createBackendModel }));

const MCP_TOOL = { description: 'reads the server', inputSchema: { type: 'object', properties: {} } };

describe('/api/chat without MCP in classroom mode', () => {
  useClassroomTestEnv({ AI_GATEWAY_API_KEY: 'vck_test' });

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unexpected network call', { status: 599 })),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends no MCP tools to the model and processes no MCP tool results', async () => {
    const service = MCPService.getInstance();
    const getTools = vi.spyOn(service, 'getToolsWithoutExecute').mockReturnValue({ server_shell: MCP_TOOL } as never);
    const processInvocations = vi.spyOn(service, 'processToolInvocations');

    const backend = streamingModel(textParts('Fertig.'));
    createBackendModel.mockImplementation(() => backend);

    const { room, anna } = setupRoom();

    const response = await chat.action({
      request: jsonRequest(
        'http://localhost/api/chat',
        {
          messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: `[Model: ${MODEL_A}]\n\nBau was` }] }],
          chatMode: 'build',
        },
        participantCookie(anna.id, room.id),
      ),
      context: Object.assign(new RouterContextProvider(), { clientAddress: '127.0.0.1', cloudflare: {} }),
      params: {},
    } as any);

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Fertig.');
    expect(getTools).not.toHaveBeenCalled();
    expect(processInvocations).not.toHaveBeenCalled();

    const toolNames = (backend.doStreamCalls[0].tools ?? []).map((tool) => tool.name);
    expect(toolNames).not.toContain('server_shell');
  });
});
