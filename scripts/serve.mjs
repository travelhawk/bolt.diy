/**
 * Minimal Node.js production server for self-hosting bolt.diy.
 *
 * No Cloudflare Pages, no Workers, no Wrangler. This mirrors the production
 * architecture of the Electron desktop app (electron/main/utils/serve.ts +
 * electron/main/index.ts): serve static assets from `build/client`, then fall
 * back to the React Router server build (`build/server/index.js`) which runs
 * the app's server routes (`/api/chat`, `/api/health`, ...) in Node.
 *
 * Hardening for running behind a TLS reverse proxy (Code-Raum):
 * - client disconnect aborts `request.signal` (stops paid LLM streams)
 * - every Set-Cookie header is forwarded
 * - X-Forwarded-Proto/Host/For honoured when TRUST_PROXY is on (default)
 * - no stack traces to clients, stream errors cannot crash the process
 * - COEP/CORP on static assets, request body limit, graceful SIGTERM
 *
 * Usage:
 *   pnpm run build:node
 *   pnpm run start:node        # or: HOST=0.0.0.0 PORT=5173 node scripts/serve.mjs
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import mime from 'mime';
import { createRequestHandler, RouterContextProvider } from 'react-router';
import {
  assetHeaders,
  bodyLimit,
  bodyLimitFor,
  envFlag,
  limitBody,
  resolveAssetPath,
  resolveForwarded,
  toNodeHeaders,
} from './serve-utils.mjs';

/* node:sqlite prints an ExperimentalWarning on Node 22; it is expected here. */
const originalEmitWarning = process.emitWarning;

process.emitWarning = function emitWarning(warning, ...args) {
  if (!String(warning?.message ?? warning).includes('SQLite')) {
    originalEmitWarning.call(process, warning, ...args);
  }
};

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 5173);
const ROOT = process.cwd();
const CLIENT_DIR = join(ROOT, 'build', 'client');
const SERVER_BUILD = join(ROOT, 'build', 'server', 'index.js');
const TRUST_PROXY = envFlag(process.env.TRUST_PROXY, true);
const BODY_LIMIT = bodyLimit(process.env);
const SHUTDOWN_GRACE_MS = 10_000;

if (!existsSync(SERVER_BUILD)) {
  console.error(`Server build not found at ${SERVER_BUILD}. Build it first with \`pnpm run build:node\`.`);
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
async function serveAsset(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return false;
  }

  const filePath = resolveAssetPath(CLIENT_DIR, req.url ?? '/');

  if (!filePath || !existsSync(filePath)) {
    return false;
  }

  const stats = statSync(filePath);

  if (!stats.isFile()) {
    return false;
  }

  const type = mime.getType(extname(filePath)) || 'application/octet-stream';
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');

  res.writeHead(200, { ...assetHeaders(type, pathname), 'content-length': stats.size });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  await pipeline(createReadStream(filePath), res);

  return true;
}

async function sendResponse(req, res, response) {
  res.writeHead(response.status, toNodeHeaders(response.headers));

  if (!response.body || req.method === 'HEAD') {
    res.end();
    return;
  }

  await pipeline(Readable.fromWeb(response.body), res);
}

function sendError(res, status, message) {
  if (res.headersSent) {
    res.destroy();
    return;
  }

  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(
    JSON.stringify({ error: true, code: status === 413 ? 'too_large' : 'server_error', message, statusCode: status }),
  );
}

const server = createServer(async (req, res) => {
  /* Abort the route's request.signal when the client goes away before the response is complete. */
  const controller = new AbortController();

  res.on('close', () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  });

  try {
    if (await serveAsset(req, res)) {
      return;
    }

    const limit = bodyLimitFor(req.url, BODY_LIMIT);
    const declaredLength = Number(req.headers['content-length']);

    if (Number.isFinite(declaredLength) && declaredLength > limit) {
      sendError(res, 413, 'Die Anfrage ist zu groß.');
      req.resume();

      return;
    }

    const { proto, host, clientAddress } = resolveForwarded(req.headers, req.socket.remoteAddress, TRUST_PROXY);
    const headers = new Headers();

    for (const [key, value] of Object.entries(req.headers)) {
      if (value !== undefined) {
        headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }
    }

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';

    const request = new Request(`${proto}://${host}${req.url ?? '/'}`, {
      method: req.method,
      headers,
      body: hasBody ? Readable.toWeb(Readable.from(limitBody(req, limit), { objectMode: false })) : undefined,
      duplex: 'half',
      signal: controller.signal,
    });

    const response = await requestHandler(request, new NodeRouterContext(clientAddress));

    await sendResponse(req, res, response);
  } catch (error) {
    if (controller.signal.aborted || error?.code === 'ERR_STREAM_PREMATURE_CLOSE') {
      res.destroy();
      return;
    }

    console.error('Error handling request:', req.method, (req.url ?? '').split('?')[0], error?.name || 'Error');

    if (error?.status === 413) {
      sendError(res, 413, 'Die Anfrage ist zu groß.');
      return;
    }

    sendError(res, 500, 'Interner Serverfehler. Bitte versuch es noch einmal.');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`⚡ bolt.diy self-hosted server listening on http://${HOST}:${PORT} (trust proxy: ${TRUST_PROXY})`);
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`${signal} received, shutting down`);

  let finishing = false;

  // Closing connections aborts running AI streams. Give metering time to record them, then close the DB.
  const finish = async () => {
    if (finishing) {
      return;
    }

    finishing = true;
    await new Promise((resolve) => setTimeout(resolve, 100));

    try {
      await globalThis.__codeRaumFlushUsage?.(3000);
    } catch {
      // ignore
    }

    try {
      globalThis.__codeRaumCloseDb?.();
    } catch {
      // ignore
    }

    process.exit(0);
  };

  server.close(finish);
  server.closeIdleConnections?.();

  setTimeout(() => {
    server.closeAllConnections?.();
    finish();
  }, SHUTDOWN_GRACE_MS).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
