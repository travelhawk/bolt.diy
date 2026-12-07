import { budgetEmptyMessage, budgetRatio, getBudgetLevel } from './classroom-chat';
import type { BudgetStatus } from '~/lib/classroom/types';
import { formatUsd, useT } from '~/lib/i18n';
import { classNames } from '~/utils/classNames';

interface BudgetBarProps {
  budget: BudgetStatus;
  className?: string;
}

/** Remaining AI budget: bar + amount in $ (de-DE), hint under 20 %, red at 0 (FR-10). */
export function BudgetBar({ budget, className }: BudgetBarProps) {
  const t = useT();
  const level = getBudgetLevel(budget);
  const percent = Math.round(budgetRatio(budget) * 100);
  const remaining = formatUsd(Math.max(0, budget.effectiveRemaining));
  const limit = formatUsd(budget.person.limit);

  const hint =
    level === 'empty' ? budgetEmptyMessage(budget) : level === 'low' ? t('Your budget is almost used up.') : undefined;

  return (
    <div
      className={classNames('flex flex-col gap-0.5 min-w-0', className)}
      data-level={level}
      title={t('{remaining} of {limit} left', { remaining, limit })}
    >
      <div className="flex items-center gap-2">
        <div
          role="meter"
          aria-label={t('Remaining budget')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={t('{remaining} of {limit} left', { remaining, limit })}
          className="relative h-1.5 w-16 sm:w-24 shrink-0 overflow-hidden rounded-full bg-bolt-elements-background-depth-3"
        >
          <div
            className={classNames('h-full rounded-full transition-all', {
              'bg-green-500': level === 'ok',
              'bg-amber-500': level === 'low',
              'bg-red-500': level === 'empty',
            })}
            style={{ width: `${percent}%` }}
          />
        </div>
        <span
          className={classNames('text-xs tabular-nums whitespace-nowrap', {
            'text-bolt-elements-textSecondary': level === 'ok',
            'text-amber-600 dark:text-amber-400': level === 'low',
            'text-red-600 dark:text-red-400 font-medium': level === 'empty',
          })}
        >
          {remaining}
        </span>
      </div>
      {hint && (
        <span
          role={level === 'empty' ? 'alert' : 'status'}
          className={classNames('text-[11px] leading-tight truncate max-w-[14rem]', {
            'text-amber-600 dark:text-amber-400': level === 'low',
            'text-red-600 dark:text-red-400': level === 'empty',
          })}
        >
          {hint}
        </span>
      )}
    </div>
  );
}
