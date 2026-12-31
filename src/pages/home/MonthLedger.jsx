import { useTranslation } from 'react-i18next';
import { Card, Skeleton, cn } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import PartFailed from './PartFailed';
import { percentChange } from './homeUtils';

/**
 * `costLine`: a fall is good news (shown green). Percent changes are only shown
 * when both months are above zero; "−200%" on a loss reads as nonsense.
 */
function Line({ label, value, previous, strong, negative, costLine = false, fmt }) {
  const change = value >= 0 ? percentChange(value, previous) : null;
  const good = change !== null && (costLine ? change <= 0 : change >= 0);
  return (
    <div className={cn('flex items-baseline gap-2 py-2', strong && 'border-t-2 border-fg pt-3 text-body')}>
      <dt className={cn('text-body-sm', strong ? 'font-bold text-fg' : 'text-muted')}>{label}</dt>
      {/* dotted leader, like a printed receipt */}
      <span aria-hidden="true" className="mb-1 flex-1 border-b border-dotted border-border" />
      <dd className="flex items-baseline gap-2">
        {change !== null && (
          <span className={cn('text-caption font-semibold', good ? 'text-success' : 'text-danger')}>
            {change >= 0 ? '+' : '−'}
            {Math.abs(change).toFixed(0)}%
          </span>
        )}
        <span className={cn('money', strong ? 'text-title-sm font-bold' : 'font-semibold', negative ? 'text-danger' : 'text-fg')}>
          {fmt(value)}
        </span>
      </dd>
    </div>
  );
}

/**
 * Month so far as a short receipt: sales, cost, expenses, stock lost and found
 * (only when there is some), and what is left. The lines add up to the net
 * profit: gross profit − expenses and salaries − stock lost + stock found.
 * Each line compares with the same days of last month.
 * unavailable: no right to see profit. onRetry: given when it could not be loaded.
 */
export default function MonthLedger({ pnl, prev, loading, unavailable, alwaysShowCosts = true, onRetry }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const fmt = (v) => fmtCurr(v, 0);
  const costs = (p) => (Number(p?.totalExpenses) || 0) + (Number(p?.totalSalaries) || 0);

  const stockLost = Number(pnl?.stockLost) || 0;
  const stockFound = Number(pnl?.stockFound) || 0;

  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-dashed border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('home.month.title')}</h2>
        <span className="text-caption text-muted">{t('home.month.vsLast')}</span>
      </div>
      <div className="px-4 pb-4 pt-1">
        {unavailable ? (
          <p className="py-6 text-center text-body-sm text-muted">{t('home.month.noAccess')}</p>
        ) : onRetry ? (
          <PartFailed onRetry={onRetry} />
        ) : loading ? (
          <div className="space-y-3 py-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ) : (
          <dl>
            <Line label={t('home.month.sales')} value={pnl?.totalRevenue ?? 0} previous={prev?.totalRevenue} fmt={fmt} />
            <Line costLine label={t('home.month.cost')} value={pnl?.totalCOGS ?? 0} previous={prev?.totalCOGS} fmt={fmt} />
            <Line label={t('home.month.grossProfit')} value={pnl?.grossProfit ?? 0} previous={prev?.grossProfit} fmt={fmt} />
            {(alwaysShowCosts || costs(pnl) !== 0) && (
              <Line costLine label={t('home.month.expenses')} value={costs(pnl)} previous={costs(prev)} fmt={fmt} />
            )}
            {stockLost !== 0 && (
              <Line costLine label={t('reports.pl.stockLost')} value={stockLost} previous={prev?.stockLost} fmt={fmt} />
            )}
            {stockFound !== 0 && <Line label={t('reports.pl.stockFound')} value={stockFound} previous={prev?.stockFound} fmt={fmt} />}
            <Line
              strong
              label={t('home.month.netProfit')}
              value={pnl?.netProfit ?? 0}
              previous={prev?.netProfit}
              negative={(pnl?.netProfit ?? 0) < 0}
              fmt={fmt}
            />
          </dl>
        )}
      </div>
    </Card>
  );
}
