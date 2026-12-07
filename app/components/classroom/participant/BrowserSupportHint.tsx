import { useEffect, useState } from 'react';
import { detectBrowserSupport, type BrowserSupport } from './browser-support';
import { APP_NAME } from '~/lib/classroom/brand';
import { useT } from '~/lib/i18n';

/** Hint for browsers where the live preview may not work (NFR-08). Joining stays possible. */
export function BrowserSupportHint({ detect = () => detectBrowserSupport(window) }: { detect?: () => BrowserSupport }) {
  const t = useT();
  const [support, setSupport] = useState<BrowserSupport | null>(null);

  // Detect after mount: the server render cannot know the browser.
  useEffect(() => setSupport(detect()), []);

  if (!support || (support.isolated && support.chromium)) {
    return null;
  }

  return (
    <div
      role="note"
      data-testid="browser-hint"
      className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
    >
      <span className="i-ph:info shrink-0 mt-0.5 text-sm" />
      <span>
        {support.isolated
          ? t('{app} works best in current Chrome or Edge. In this browser the preview may not work.', {
              app: APP_NAME,
            })
          : t('This browser cannot run the live preview. Please use current Chrome or Edge on a laptop or tablet.')}
      </span>
    </div>
  );
}
