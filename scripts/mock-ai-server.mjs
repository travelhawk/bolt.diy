#!/usr/bin/env node
/*
 * Mock AI backend for Code-Raum (OpenAI/OpenRouter-compatible). No real model,
 * no costs: use it to test the full classroom flow end to end.
 *
 * Start:
 *   node scripts/mock-ai-server.mjs [--port 8787] [--fail 500|down] [--delay 30] [--artifact]
 *
 * Point the app at it:
 *   AI_PROVIDER=openrouter OPENROUTER_BASE_URL=http://localhost:8787 OPEN_ROUTER_API_KEY=mock pnpm run dev
 *
 * Endpoints (also under /api/v1/...):
 *   GET  /models             model list with OpenRouter pricing (USD per token) and input modalities
 *   POST /chat/completions   SSE stream (stream: true) or JSON; final usage chunk with `cost`
 *   POST /__mock/fail        switch failure mode at runtime: body {"mode":"ok"|"500"|"down"}
 *
 * Flags / env:
 *   --port, MOCK_AI_PORT        port (default 8787)
 *   --fail, MOCK_AI_FAIL        "500": every completion answers HTTP 500;
 *                               "down": the connection is closed without an answer
 *   --delay, MOCK_AI_DELAY_MS   delay between stream chunks in ms (default 30), handy to test "stop"
 *   --artifact                  answer with a small boltArtifact that creates index.html
 *
 * Expected app behaviour: "500"/"down" show the German message "Die KI ist gerade
 * nicht erreichbar ..." and charge no budget (FR-08).
 */
import http from 'node:http';
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    port: { type: 'string' },
    fail: { type: 'string' },
    delay: { type: 'string' },
    artifact: { type: 'boolean', default: false },
  },
});

const PORT = Number(args.port ?? process.env.MOCK_AI_PORT ?? 8787);
const DELAY_MS = Number(args.delay ?? process.env.MOCK_AI_DELAY_MS ?? 30);

let failMode = args.fail ?? process.env.MOCK_AI_FAIL ?? 'ok';

const MODELS = [
  { id: 'mock/fast', name: 'Mock Fast', prompt: 0.0000002, completion: 0.0000008 },
  { id: 'mock/strong', name: 'Mock Strong', prompt: 0.000003, completion: 0.000015, images: true },
  {
    id: 'anthropic/claude-sonnet-4.5',
    name: 'Claude Sonnet 4.5 (mock)',
    prompt: 0.000003,
    completion: 0.000015,
    images: true,
  },
  { id: 'openai/gpt-5-mini', name: 'GPT-5 mini (mock)', prompt: 0.00000025, completion: 0.000002 },
];

const ARTIFACT = `<boltArtifact id="mock-page" title="Mock-Seite">
<boltAction type="file" filePath="index.html"><!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Mock</title></head>
<body><h1>Hallo aus dem Mock-Server</h1></body></html>
</boltAction>
</boltArtifact>`;

function priceOf(modelId) {
  return MODELS.find((model) => model.id === modelId) ?? MODELS[0];
}

function textOf(content) {
  if (typeof content === 'string') {
    return content;
  }

  return Array.isArray(content)
    ? content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('')
    : '';
}

function answerFor(body) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  const question = textOf(lastUser?.content).replace(/\s+/g, ' ').trim().slice(0, 60);
  const intro = `Hallo! Das ist eine Testantwort vom Mock-Server zu: "${question}".`;

  return args.artifact ? `${intro}\n\n${ARTIFACT}` : `${intro} Es fallen keine echten Kosten an.`;
}

function usageFor(body, answer) {
  const promptChars = JSON.stringify(body.messages ?? []).length;
  const promptTokens = Math.ceil(promptChars / 4);
  const completionTokens = Math.ceil(answer.length / 4);
  const price = priceOf(body.model);
  const cost = promptTokens * price.prompt + completionTokens * price.completion;

  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens,
    cost: Number(cost.toFixed(8)),
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];

  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf8');

  return raw ? JSON.parse(raw) : {};
}

async function completions(req, res) {
  const body = await readBody(req);

  if (failMode === 'down') {
    req.socket.destroy();
    return;
  }

  if (failMode === '500') {
    sendJson(res, 500, { error: { message: 'Mock upstream failure', code: 500 } });
    return;
  }

  const answer = answerFor(body);
  const usage = usageFor(body, answer);
  const id = `gen-mock-${Date.now()}`;
  const model = body.model ?? MODELS[0].id;

  if (!body.stream) {
    sendJson(res, 200, {
      id,
      object: 'chat.completion',
      model,
      choices: [{ index: 0, message: { role: 'assistant', content: answer }, finish_reason: 'stop' }],
      usage,
    });
    return;
  }

  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });

  let closed = false;
  res.on('close', () => {
    closed = true;
  });

  const send = (payload) => res.write(`data: ${JSON.stringify(payload)}\n\n`);
  const words = answer.match(/\S+\s*/g) ?? [answer];

  for (const [index, word] of words.entries()) {
    if (closed) {
      return;
    }

    send({
      id,
      object: 'chat.completion.chunk',
      model,
      choices: [
        {
          index: 0,
          delta: index === 0 ? { role: 'assistant', content: word } : { content: word },
          finish_reason: null,
        },
      ],
    });
    await sleep(DELAY_MS);
  }

  send({
    id,
    object: 'chat.completion.chunk',
    model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage,
  });
  res.end('data: [DONE]\n\n');
}

const server = http.createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^\/api\/v1/, '');

  try {
    if (req.method === 'GET' && path === '/models') {
      sendJson(res, 200, {
        data: MODELS.map((model) => ({
          id: model.id,
          name: model.name,
          context_length: 128000,
          architecture: { input_modalities: model.images ? ['text', 'image'] : ['text'], output_modalities: ['text'] },
          pricing: { prompt: String(model.prompt), completion: String(model.completion) },
        })),
      });
      return;
    }

    if (req.method === 'POST' && path === '/chat/completions') {
      await completions(req, res);
      return;
    }

    if (req.method === 'POST' && path === '/__mock/fail') {
      const { mode } = await readBody(req);
      failMode = ['500', 'down'].includes(mode) ? mode : 'ok';
      sendJson(res, 200, { mode: failMode });
      console.log(`[mock-ai] failure mode: ${failMode}`);

      return;
    }

    sendJson(res, 404, { error: { message: 'Not found' } });
  } catch (error) {
    sendJson(res, 400, { error: { message: error instanceof Error ? error.message : 'Bad request' } });
  }
});

server.listen(PORT, () => {
  const { port } = server.address();
  console.log(`[mock-ai] listening on http://localhost:${port} (failure mode: ${failMode})`);
});
