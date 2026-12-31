import { useTranslation } from 'react-i18next';
import { Card, Skeleton } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import PartFailed from './PartFailed';

/**
 * Last 7 days as simple stacked bars (cash below, credit on top). Today's bar
 * is solid; earlier days are lighter, so the eye lands on today first.
 * onRetry: given when they could not be loaded.
 */
export default function WeekBars({ trend, loading, showCredit = true, onRetry }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const days = Array.isArray(trend) ? trend : [];
  const max = Math.max(1, ...days.map((d) => Number(d.total) || 0));
  const weekTotal = days.reduce((s, d) => s + (Number(d.total) || 0), 0);
  const dayName = (iso) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(i18n.language === 'ur' ? 'ur-PK' : 'en-GB', { weekday: 'short', timeZone: 'UTC' });

  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('home.week.title')}</h2>
        {!loading && !onRetry && <span className="money text-body-sm font-semibold text-fg">{fmtCurr(weekTotal, 0)}</span>}
      </div>
      <div className="px-4 pb-4 pt-5">
        {onRetry ? (
          <PartFailed onRetry={onRetry} />
        ) : loading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            <ol className="flex h-40 items-end gap-2 sm:gap-3" aria-label={t('home.week.chartLabel')}>
              {days.map((d, i) => {
                const isToday = i === days.length - 1;
                const total = Number(d.total) || 0;
                const cashPct = total > 0 ? ((Number(d.cash) || 0) / total) * 100 : 0;
                return (
                  <li key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${dayName(d.date)}: ${fmtCurr(total, 0)}`}>
                    <span className="sr-only">{`${dayName(d.date)}: ${fmtCurr(total, 0)}`}</span>
                    <div
                      className={`flex flex-col-reverse overflow-hidden rounded-t-md ${isToday ? '' : 'opacity-60'}`}
                      style={{ height: `${Math.max(total > 0 ? 4 : 1.5, (total / max) * 100)}%` }}
                    >
                      <div className={total > 0 ? 'bg-primary' : 'bg-border'} style={{ height: total > 0 ? `${cashPct}%` : '100%' }} />
                      {total > 0 && <div className="flex-1 bg-primary/40" />}
                    </div>
                  </li>
                );
              })}
            </ol>
            <ol className="mt-2 flex gap-2 sm:gap-3" aria-hidden="true">
              {days.map((d, i) => (
                <li
                  key={d.date}
                  className={`flex-1 text-center text-caption ${i === days.length - 1 ? 'font-bold text-fg' : 'text-muted'}`}
                >
                  {i === days.length - 1 ? t('home.week.today') : dayName(d.date)}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex gap-4 text-caption text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-primary" aria-hidden="true" />
                {t('home.till.cash')}
              </span>
              {showCredit && (
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-primary/40" aria-hidden="true" />
                  {t('home.till.credit')}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
