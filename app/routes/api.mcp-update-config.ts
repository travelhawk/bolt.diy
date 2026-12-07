import type { ActionFunctionArgs } from 'react-router';
import { classroomDeniedRouteResponse } from '~/lib/.server/classroom/api-gate';
import { MCPService, type MCPConfig } from '~/lib/services/mcpService';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('api.mcp-update-config');

export async function action({ request, context }: ActionFunctionArgs) {
  // Code-Raum: no MCP on a classroom server (the root gate blocks this route too).
  const denied = classroomDeniedRouteResponse(context?.cloudflare?.env);

  if (denied) {
    return denied;
  }

  try {
    const mcpConfig = (await request.json()) as MCPConfig;

    if (!mcpConfig || typeof mcpConfig !== 'object') {
      return Response.json({ error: 'Invalid MCP servers configuration' }, { status: 400 });
    }

    const mcpService = MCPService.getInstance();
    const serverTools = await mcpService.updateConfig(mcpConfig);

    return Response.json(serverTools);
  } catch (error) {
    logger.error('Error updating MCP config:', error);
    return Response.json({ error: 'Failed to update MCP config' }, { status: 500 });
  }
}
