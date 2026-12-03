import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import Card from './Card';
import Skeleton from './Skeleton';
import '../i18n';

/**
 * One key number with its change against the previous period.
 * value: already formatted (e.g. "Rs. 12,500").
 * change: percentage number (12.5 = +12.5%), or null when there is nothing to compare.
 * goodWhenUp: false for things like expenses, where going up is bad.
 */
export default function StatCard({
  label,
  value,
  change,
  changeLabel,
  goodWhenUp = true,
  icon,
  loading = false,
  className,
}) {
  const { t } = useTranslation();
  const hasChange = typeof change === 'number' && Number.isFinite(change);
  const direction = !hasChange || change === 0 ? 'flat' : change > 0 ? 'up' : 'down';
  const good = direction === 'flat' ? null : (direction === 'up') === goodWhenUp;
  const tone = good === null ? 'text-muted' : good ? 'text-success' : 'text-danger';
  const arrow = { up: '▲', down: '▼', flat: '–' }[direction];
  const words = { up: t('common.up'), down: t('common.down'), flat: t('common.noChange') }[
    direction
  ];

  return (
    <Card className={cn('p-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-body-sm font-medium text-muted">{label}</p>
        {icon && (
          <span className="text-muted" aria-hidden="true">
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-2 h-8 w-32" />
          <Skeleton className="mt-2 h-4 w-24" />
        </>
      ) : (
        <>
          <p className="money mt-1 text-title font-bold text-fg">{value}</p>
          {hasChange && (
            <p className={cn('mt-1 flex items-center gap-1 text-caption font-medium', tone)}>
              <span aria-hidden="true">{arrow}</span>
              <span className="sr-only">{words}</span>
              <span className="money">{Math.abs(change).toFixed(1)}%</span>
              <span className="font-normal text-muted">
                {changeLabel ?? t('common.vsPrevious')}
              </span>
            </p>
          )}
        </>
      )}
    </Card>
  );
}
