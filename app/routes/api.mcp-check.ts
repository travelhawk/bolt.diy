import type { LoaderFunctionArgs } from 'react-router';
import { classroomDeniedRouteResponse } from '~/lib/.server/classroom/api-gate';
import { MCPService } from '~/lib/services/mcpService';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('api.mcp-check');

export async function loader({ context }: LoaderFunctionArgs) {
  // Code-Raum: no MCP on a classroom server (the root gate blocks this route too).
  const denied = classroomDeniedRouteResponse(context?.cloudflare?.env);

  if (denied) {
    return denied;
  }

  try {
    const mcpService = MCPService.getInstance();
    const serverTools = await mcpService.checkServersAvailabilities();

    return Response.json(serverTools);
  } catch (error) {
    logger.error('Error checking MCP servers:', error);
    return Response.json({ error: 'Failed to check MCP servers' }, { status: 500 });
  }
}
