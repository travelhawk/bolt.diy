import { logWarn } from './log';
import { resolveDefaultLocale, type Locale } from '~/lib/i18n/t';

/*
 * Code-Raum configuration. Everything comes from environment variables
 * (NFR-06). `process.env` wins; a Cloudflare-style env object is the fallback.
 */

export type AiProviderKind = 'gateway' | 'openrouter' | 'ollama';

export interface ClassroomConfig {
  enabled: boolean;
  adminPassword?: string;
  sessionSecret?: string;
  dataDir: string;
  aiProvider: AiProviderKind;
  aiGatewayApiKey?: string;
  aiGatewayBaseUrl?: string;
  openRouterApiKey?: string;
  openRouterBaseUrl: string;
  ollamaBaseUrl?: string;
  monthlyBudgetUsd: number;
  retentionDays: number;
  shareMaxBytes: number;
  publicUrl?: string;
  trustProxy: boolean;
  defaultLocale: Locale;
  fallbackPriceInputPerMTok: number;
  fallbackPriceOutputPerMTok: number;
}

type EnvSource = object | undefined | null;

function pick(name: string, fallbackEnv: EnvSource): string | undefined {
  const fromProcess = typeof process !== 'undefined' ? process.env?.[name] : undefined;

  if (typeof fromProcess === 'string' && fromProcess.trim() !== '') {
    return fromProcess.trim();
  }

  const fromFallback = (fallbackEnv as Record<string, unknown> | undefined | null)?.[name];

  if (typeof fromFallback === 'string' && fromFallback.trim() !== '') {
    return fromFallback.trim();
  }

  return undefined;
}

const reportedInvalid = new Set<string>();

/**
 * Parse a number from the environment. A German decimal comma is accepted
 * ("10,50"). A value that is set but not a number logs a warning once and
 * returns `invalid` (default: the fallback). Budgets pass `invalid: 0`, so a
 * typo blocks spending instead of raising the limit.
 */
function number(
  name: string,
  fallback: number,
  env: EnvSource,
  { min = 0, invalid = fallback }: { min?: number; invalid?: number } = {},
): number {
  const raw = pick(name, env);

  if (raw === undefined) {
    return fallback;
  }

  // Plain number with an optional decimal point or comma. "1.000" or "1,000" is ambiguous and rejected.
  const plain = /^\d+(?:[.,]\d+)?$/.test(raw) && !/^\d{1,3}[.,]\d{3}$/.test(raw);
  const value = plain ? Number(raw.replace(',', '.')) : Number.NaN;

  if (Number.isFinite(value) && value >= min) {
    return value;
  }

  if (!reportedInvalid.has(`${name}=${raw}`)) {
    reportedInvalid.add(`${name}=${raw}`);
    logWarn('config_invalid_number', { name, using: invalid });
  }

  return invalid;
}

function flag(name: string, fallback: boolean, env: EnvSource): boolean {
  const raw = pick(name, env)?.toLowerCase();

  if (raw === undefined) {
    return fallback;
  }

  if (['0', 'off', 'false', 'no'].includes(raw)) {
    return false;
  }

  if (['1', 'on', 'true', 'yes'].includes(raw)) {
    return true;
  }

  return fallback;
}

function aiProvider(env: EnvSource): AiProviderKind {
  const raw = pick('AI_PROVIDER', env)?.toLowerCase();

  return raw === 'openrouter' || raw === 'ollama' ? raw : 'gateway';
}

function publicUrl(env: EnvSource): string | undefined {
  const raw = pick('PUBLIC_URL', env);

  if (!raw) {
    return undefined;
  }

  try {
    return new URL(raw).origin;
  } catch {
    return undefined;
  }
}

/*
 * Dev fallback (decision): classroom mode needs `node:sqlite`. `pnpm run dev`
 * renders in workerd, which has no sqlite, so there classroom mode cannot work.
 * When sqlite is missing AND we run a dev build (Vite `import.meta.env.DEV` or
 * NODE_ENV=development), classroom mode turns off with one warning: dev is
 * plain upstream mode. A production build never turns it off on its own: a
 * missing sqlite there must fail loudly (DB errors) instead of silently
 * serving an unprotected editor. A missing `process.getBuiltinModule` alone is
 * not used as a signal, because old Node versions in production lack it too.
 */

export interface RuntimeProbe {
  sqlite: boolean;
  dev: boolean;
}

let runtimeProbe: RuntimeProbe | undefined;
let devFallbackWarned = false;

function detectSqlite(): boolean {
  try {
    const getBuiltin =
      typeof process !== 'undefined'
        ? (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule
        : undefined;

    if (typeof getBuiltin !== 'function') {
      return false;
    }

    const mod = getBuiltin('node:sqlite') as { DatabaseSync?: unknown } | undefined;

    return Boolean(mod?.DatabaseSync);
  } catch {
    return false;
  }
}

function detectDev(): boolean {
  const viteDev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;
  const nodeEnv = typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined;

  return viteDev || nodeEnv === 'development';
}

function getRuntimeProbe(): RuntimeProbe {
  if (!runtimeProbe) {
    runtimeProbe = { sqlite: detectSqlite(), dev: detectDev() };
  }

  return runtimeProbe;
}

/** Test hook: force the runtime probe (`undefined` re-detects) and reset the one-time warning. */
export function setRuntimeProbeForTests(probe?: RuntimeProbe) {
  runtimeProbe = probe;
  devFallbackWarned = false;
}

function classroomEnabled(env: EnvSource): boolean {
  if (!flag('CLASSROOM_MODE', true, env)) {
    return false;
  }

  const probe = getRuntimeProbe();

  if (!probe.sqlite && probe.dev) {
    if (!devFallbackWarned) {
      devFallbackWarned = true;
      logWarn('classroom_mode_dev_fallback', {
        reason: 'node:sqlite unavailable in dev runtime (workerd); classroom mode is off. Use build:node + start:node.',
      });
    }

    return false;
  }

  return true;
}

/**
 * Read the configuration. Cheap; called per request so env changes in tests
 * (vi.stubEnv) take effect immediately.
 *
 * @param env optional fallback env (e.g. `context.cloudflare.env`)
 */
export function getClassroomConfig(env?: EnvSource): ClassroomConfig {
  const enabled = classroomEnabled(env);

  return {
    enabled,
    adminPassword: pick('ADMIN_PASSWORD', env),
    sessionSecret: pick('SESSION_SECRET', env),
    dataDir: pick('DATA_DIR', env) ?? './data',
    aiProvider: aiProvider(env),
    aiGatewayApiKey: pick('AI_GATEWAY_API_KEY', env),
    aiGatewayBaseUrl: pick('AI_GATEWAY_BASE_URL', env),
    openRouterApiKey: pick('OPEN_ROUTER_API_KEY', env),
    openRouterBaseUrl: (pick('OPENROUTER_BASE_URL', env) ?? 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    ollamaBaseUrl: pick('OLLAMA_API_BASE_URL', env)?.replace(/\/+$/, ''),
    monthlyBudgetUsd: number('MONTHLY_BUDGET_USD', 50, env, { invalid: 0 }),
    retentionDays: number('RETENTION_DAYS', 30, env),
    shareMaxBytes: number('SHARE_MAX_BYTES', 10 * 1024 * 1024, env, { min: 1 }),
    publicUrl: publicUrl(env),
    trustProxy: flag('TRUST_PROXY', true, env),
    defaultLocale: resolveDefaultLocale(pick('DEFAULT_LOCALE', env), enabled),
    fallbackPriceInputPerMTok: number('FALLBACK_PRICE_INPUT_PER_MTOK', 15, env),
    fallbackPriceOutputPerMTok: number('FALLBACK_PRICE_OUTPUT_PER_MTOK', 75, env),
  };
}

/** True unless CLASSROOM_MODE is explicitly off (or the dev fallback above applies). */
export function isClassroomMode(env?: EnvSource): boolean {
  return classroomEnabled(env);
}
