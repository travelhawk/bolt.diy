import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

/*
 * Code-Raum operations contract: Docker image, compose stack with Caddy,
 * documented env vars and the upstream e2e setup (FR-01, NFR-05, NFR-06).
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const exists = (path: string) => existsSync(new URL(path, import.meta.url));

type Service = {
  build?: { target?: string };
  ports?: unknown[];
  expose?: unknown[];
  volumes?: string[];
  profiles?: string[];
  environment?: string[];
  init?: boolean;
};

const compose = parse(read('../docker-compose.yaml')) as {
  services: Record<string, Service>;
  volumes: Record<string, { name?: string } | null>;
};

function productionStage(dockerfile: string) {
  const start = dockerfile.search(/^FROM\s+\S+\s+AS\s+bolt-ai-production\s*$/m);
  expect(start).toBeGreaterThanOrEqual(0);

  const rest = dockerfile.slice(start);
  const next = rest.slice(1).search(/^FROM\s/m);

  const body = next === -1 ? rest : rest.slice(0, next + 1);

  // Instructions only, comments removed
  return body
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
}

describe('production Docker image', () => {
  const stage = productionStage(read('../Dockerfile'));

  it('runs the Node server directly as an unprivileged user', () => {
    expect(stage).toMatch(/^CMD \["node", "scripts\/serve\.mjs"\]$/m);
    expect(stage).toMatch(/^USER node$/m);
    expect(stage).not.toMatch(/pnpm/);
  });

  it('needs no Wrangler or Cloudflare at runtime', () => {
    expect(stage.toLowerCase()).not.toContain('wrangler');
  });

  it('has a writable data dir, quiet SQLite warnings and a health check on /api/health', () => {
    expect(stage).toContain('DATA_DIR=/app/data');
    expect(stage).toMatch(/chown node:node \/app\/data/);
    expect(stage).toContain('NODE_OPTIONS=--disable-warning=ExperimentalWarning');
    expect(stage).toMatch(/HEALTHCHECK[\s\S]*\/api\/health/);
  });

  it('ships the MIT license (NFR-09)', () => {
    expect(stage).toContain('/app/LICENSE');
    expect(read('../.dockerignore')).not.toMatch(/^LICENSE$/m);
    expect(read('../LICENSE')).toMatch(/MIT License/);
  });
});

describe('docker compose stack', () => {
  const app = compose.services['app-prod'];
  const caddy = compose.services.caddy;

  it('starts app and Caddy without a profile', () => {
    expect(app.build?.target).toBe('bolt-ai-production');
    expect(app.profiles).toBeUndefined();
    expect(caddy.profiles).toBeUndefined();
  });

  it('keeps data in a named volume (NFR-05)', () => {
    expect(app.volumes).toContain('coderaum-data:/app/data');
    expect(compose.volumes['coderaum-data']?.name).toBe('coderaum-data');
  });

  it('does not publish the app port, only Caddy is reachable', () => {
    expect(app.ports).toBeUndefined();
    expect(caddy.ports).toEqual(expect.arrayContaining(['80:80', '443:443']));
  });

  it('mounts the Caddyfile that proxies to the app with streaming', () => {
    expect(caddy.volumes).toContain('./deploy/caddy/Caddyfile:/etc/caddy/Caddyfile:ro');

    const caddyfile = read('../deploy/caddy/Caddyfile');
    expect(caddyfile).toContain('{$DOMAIN');
    expect(caddyfile).toMatch(/reverse_proxy app-prod:5173 \{[\s\S]*flush_interval -1/);
  });
});

describe('configuration docs', () => {
  const envExample = read('../.env.example');
  const codeRaumSection = envExample.slice(0, envExample.indexOf('# Upstream bolt.diy'));

  it('documents every variable read by the classroom config', () => {
    const config = read('../app/lib/.server/classroom/config.ts');
    const names = new Set(Array.from(config.matchAll(/(?:pick|number|flag)\('([A-Z0-9_]+)'/g), ([, name]) => name));

    expect(names.size).toBeGreaterThan(10);

    for (const name of [...names, 'DOMAIN', 'PUBLIC_URL']) {
      expect(codeRaumSection, name).toMatch(new RegExp(`^(?:# )?${name}=`, 'm'));
    }
  });

  it('keeps upstream provider keys commented out', () => {
    const upstream = envExample.slice(envExample.indexOf('# Upstream bolt.diy'));
    const active = upstream.split('\n').filter((line) => /^[A-Za-z_]+=/.test(line));

    expect(active).toEqual([]);
  });

  it('ships the German operation guides and does not git-ignore them', () => {
    expect(exists('../docs/coderaum/BETRIEB.md')).toBe(true);
    expect(exists('../docs/coderaum/LOKAL.md')).toBe(true);
    expect(read('../.gitignore')).toMatch(/^!docs\/coderaum\/\*\.md$/m);
  });
});

describe('upstream e2e tests', () => {
  it('run against plain bolt.diy (CLASSROOM_MODE=off, passed into the dev worker)', () => {
    const config = read('../playwright.config.e2e.ts');

    expect(config).toMatch(/env:\s*\{[^}]*CLASSROOM_MODE:\s*'off'/);
    expect(config).toMatch(/env:\s*\{[^}]*CLOUDFLARE_INCLUDE_PROCESS_ENV:\s*'true'/);
  });
});
