/**
 * Minimal Node.js production server for self-hosting bolt.diy.
 *
 * No Cloudflare Pages, no Workers, no Wrangler. This mirrors the production
 * architecture of the Electron desktop app (electron/main/utils/serve.ts +
 * electron/main/index.ts): serve static assets from `build/client`, then fall
 * back to the React Router server build (`build/server/index.js`) which runs
 * the app's server routes (`/api/chat`, `/api/health`, ...) in Node.
 *
 * Usage:
 *   pnpm run build:node
 *   pnpm run start:node        # or: HOST=0.0.0.0 PORT=5173 node scripts/serve.mjs
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { createReadableStreamFromReadable } from '@react-router/node';
import { createRequestHandler, RouterContextProvider } from 'react-router';
import mime from 'mime';

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 5173);
const ROOT = process.cwd();
const CLIENT_DIR = join(ROOT, 'build', 'client');
const SERVER_BUILD = join(ROOT, 'build', 'server', 'index.js');

if (!existsSync(SERVER_BUILD)) {
  console.error(
    `Server build not found at ${SERVER_BUILD}. Build it first with \`pnpm run build:node\`.`,
  );
  process.exit(1);
}

const serverBuild = await import(pathToFileURL(SERVER_BUILD).href);
const requestHandler = createRequestHandler(serverBuild, process.env.NODE_ENV ?? 'production');

/**
 * Routes read `context.cloudflare.env` unconditionally (see
 * app/lib/cloudflare-context.ts). Hand them empty Cloudflare bindings, exactly
 * like the Electron main process does, so the LLM provider code falls back to
 * `process.env` for API keys and base URLs provided via docker-compose/.env.
 */
class NodeRouterContext extends RouterContextProvider {
  constructor(clientAddress) {
    super();
    this.cloudflare = {};
    this.clientAddress = clientAddress;
  }
}

/** Serve a static file from build/client, guarding against path traversal. */
function serveAsset(url) {
  const { pathname } = new URL(url, 'http://localhost');
  const filePath = normalize(join(CLIENT_DIR, decodeURIComponent(pathname)));

  if (!filePath.startsWith(CLIENT_DIR) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    return undefined;
  }

  const type = mime.getType(extname(filePath)) || 'application/octet-stream';

  return new Response(createReadableStreamFromReadable(createReadStream(filePath)), {
    headers: { 'content-type': type },
  });
}

function sendResponse(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));

  if (!response.body) {
    res.end();
    return;
  }

  Readable.fromWeb(response.body).pipe(res);
}

const server = createServer(async (req, res) => {
  try {
    const url = req.url ?? '/';

    const asset = serveAsset(url);

    if (asset) {
      sendResponse(res, asset);
      return;
    }

    const headers = new Headers();

    for (const [key, value] of Object.entries(req.headers)) {
      if (value !== undefined) {
        headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }
    }

    const request = new Request(`http://${req.headers.host || 'localhost'}${url}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req),
      duplex: 'half',
    });

    const response = await requestHandler(
      request,
      new NodeRouterContext(req.socket.remoteAddress || ''),
    );

    sendResponse(res, response);
  } catch (error) {
    console.error('Error handling request:', req.method, req.url, error);

    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'text/plain' });
    }

    res.end(error?.stack || String(error));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`⚡ bolt.diy self-hosted server listening on http://${HOST}:${PORT}`);
});
