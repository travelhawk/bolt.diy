import { APP_NAME } from '~/lib/classroom/brand';
import { classNames } from '~/utils/classNames';

/** Text wordmark for classroom mode ("cmd" in ink, ".diy" in the cmd one accent). Size it with a text-* class. */
export function BrandLogo({ className }: { className?: string }) {
  const dot = APP_NAME.indexOf('.');
  const head = dot > 0 ? APP_NAME.slice(0, dot) : APP_NAME;
  const tail = dot > 0 ? APP_NAME.slice(dot) : '';

  return (
    <span
      className={classNames('inline-flex items-baseline font-bold tracking-tight leading-none select-none', className)}
      aria-label={APP_NAME}
    >
      <span className="text-bolt-elements-textPrimary" aria-hidden="true">
        {head}
      </span>
      {tail && (
        <span className="text-bolt-elements-item-contentAccent" aria-hidden="true">
          {tail}
        </span>
      )}
    </span>
  );
}
