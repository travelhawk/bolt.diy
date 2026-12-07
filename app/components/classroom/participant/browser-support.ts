/*
 * Browser check for the join page (NFR-08). WebContainer needs a
 * cross-origin isolated page (SharedArrayBuffer); Chrome and Edge work best.
 * The result is only a hint: joining stays possible.
 */

export interface BrowserSupport {
  isolated: boolean;
  chromium: boolean;
}

interface BrowserLike {
  crossOriginIsolated?: boolean;
  SharedArrayBuffer?: unknown;
  navigator?: {
    userAgent?: string;
    userAgentData?: { brands?: Array<{ brand: string }> };
  };
}

export function detectBrowserSupport(win: BrowserLike | undefined): BrowserSupport {
  if (!win) {
    return { isolated: true, chromium: true };
  }

  const isolated = win.crossOriginIsolated === true && typeof win.SharedArrayBuffer === 'function';
  const brands = win.navigator?.userAgentData?.brands;
  const userAgent = win.navigator?.userAgent ?? '';

  const chromium = Array.isArray(brands)
    ? brands.some(({ brand }) => /chromium|google chrome|microsoft edge/i.test(brand))
    : /\b(Chrome|Chromium|Edg)\//.test(userAgent) && !/\b(Firefox|FxiOS|CriOS|EdgiOS)\b/.test(userAgent);

  return { isolated, chromium };
}

export function isFullySupported(support: BrowserSupport): boolean {
  return support.isolated && support.chromium;
}
