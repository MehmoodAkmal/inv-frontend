import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Skeleton, cn, focusRing } from '../../design-system';
import { useCurrency } from '../../utils/currency';
import { packText } from '../../utils/packs';
import { formatQty } from '../stock/stockShared';
import { stockValue } from './branchUtils';

const TOP = 5;

/** Stock value at cost and the five lowest items, with a link to the stock screen. */
export default function BranchStockCard({ stock, lowStock, showValue, showLow }) {
  const { t } = useTranslation();
  const { fmtCurr } = useCurrency();
  const low = [...(lowStock.data ?? [])].sort((a, b) => (a.currentQuantity ?? 0) - (b.currentQuantity ?? 0));

  return (
    <Card>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 className="text-body font-semibold text-fg">{t('branchPage.stock.title')}</h2>
        <Link to="/stock" className={cn('rounded text-body-sm font-semibold text-primary hover:underline', focusRing)}>
          {t('branchPage.stock.seeAll')}
        </Link>
      </div>
      {showValue && (
        <div className="border-b border-dashed border-border px-4 py-3">
          <p className="text-caption text-muted">{t('branchPage.stock.value')}</p>
          {stock.isLoading ? (
            <Skeleton className="mt-1 h-7 w-32" />
          ) : (
            <p className="money text-title font-bold text-fg">{fmtCurr(stockValue(stock.data), 0)}</p>
          )}
        </div>
      )}
      {showLow && (
        <div className="px-4 py-3">
          <p className="text-body-sm font-semibold text-fg">{t('branchPage.stock.lowTitle', { count: low.length })}</p>
          {lowStock.isLoading ? (
            <div className="mt-2 space-y-2">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </div>
          ) : low.length === 0 ? (
            <p className="mt-1 text-body-sm text-muted">{t('branchPage.stock.noLow')}</p>
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {low.slice(0, TOP).map((r) => (
                <li key={String(r.itemId)} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                  <span className="min-w-0 truncate text-fg">{r.itemName}</span>
                  <span className={cn('money shrink-0 font-semibold', (r.currentQuantity ?? 0) === 0 ? 'text-danger' : 'text-warning')}>
                    {t('branchPage.stock.left', { qty: packText(r.currentQuantity, r, t) ?? formatQty(r.currentQuantity), reorder: formatQty(r.reorderLevel) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
