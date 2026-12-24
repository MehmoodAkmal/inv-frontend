import { useTranslation } from 'react-i18next';
import { Badge, Button, Card } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { formatDateTime } from '../../stock/stockShared';
import { formatDay } from '../../dayclose/dayCloseUtils';
import { canCorrectStock, personName, priceLines, reasonLines, resolutionKey, saleDay, shortLines, soldAfterDayClose, soldTime } from './reviewUtils';

/**
 * One flagged sale: where, when, who, what was wrong (short stock, a price
 * change, sold after the day was closed) and the decision. "Stock corrected"
 * only shows when something was short. blockedBy ('ownerOnly' | 'ownSale'): this
 * person may not decide, so the reason shows instead of the buttons.
 */
export default function ReviewCard({ sale, onDecide, blockedBy = null }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const pending = sale.reviewStatus === 'pending';
  const seller = personName(sale.createdBy);
  const shorts = shortLines(sale);
  const prices = priceLines(sale);
  const reasons = reasonLines(sale);
  const afterClose = soldAfterDayClose(sale);
  const day = saleDay(sale);

  return (
    <Card as="li" className="flex flex-col gap-3 p-4" data-testid="review-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body font-semibold text-fg">{sale.branchId?.name ?? ''}</p>
          <p className="text-caption text-muted">
            {t('salesReview.soldAt', { time: formatDateTime(soldTime(sale), i18n.language) })}
            {seller ? ` · ${t('salesReview.by', { name: seller })}` : ''}
            {sale.syncedAt ? ` · ${t('salesReview.sentAt', { time: formatDateTime(sale.syncedAt, i18n.language) })}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="money text-body font-bold text-fg">{fmtCurr(sale.totalAmount)}</span>
          <Badge variant={pending ? 'warning' : 'success'}>{t(resolutionKey(sale.reviewStatus))}</Badge>
        </div>
      </div>

      <ul className="flex flex-col gap-1 rounded-md bg-warning/10 p-3">
        {afterClose && (
          <li className="text-body-sm font-semibold text-fg" data-testid="review-day-closed">
            {day
              ? t('salesReview.dayClosedLine', { day: formatDay(day, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }) })
              : t('salesReview.dayClosedLineNoDay')}
          </li>
        )}
        {reasons.map((r) => (
          <li key={r} className="text-body-sm font-semibold text-fg" data-testid={`review-${r}`}>
            {t(`salesReview.reasons.${r}`)}
          </li>
        ))}
        {shorts.map((l, i) => (
          <li key={`${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {t('salesReview.shortLine', { sold: l.quantity, had: l.had, short: l.shortQuantity })}
          </li>
        ))}
        {prices.map((l, i) => (
          <li key={`price-${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {t('salesReview.priceLine', { charged: fmtCurr(l.sellingPrice), price: fmtCurr(l.listPrice) })}
          </li>
        ))}
      </ul>

      {sale.customerId?.name && (
        <p className="text-caption text-muted">{t('salesReview.customer', { name: sale.customerId.name })}</p>
      )}

      {pending && blockedBy ? (
        <p className="rounded-md bg-fg/5 p-3 text-body-sm text-muted" data-testid="review-blocked">
          {t(`salesReview.blocked.${blockedBy}`)}
        </p>
      ) : pending ? (
        <div className="flex flex-wrap gap-2">
          {canCorrectStock(sale) && (
            <Button onClick={() => onDecide(sale, 'stock_corrected')}>{t('salesReview.actions.stock_corrected')}</Button>
          )}
          <Button variant={canCorrectStock(sale) ? 'secondary' : 'primary'} onClick={() => onDecide(sale, 'accepted')}>
            {t('salesReview.actions.accepted')}
          </Button>
        </div>
      ) : (
        <p className="text-caption text-muted">
          {t('salesReview.decided', {
            name: personName(sale.reviewedBy) || '—',
            time: formatDateTime(sale.reviewedAt, i18n.language),
          })}
          {sale.reviewNote ? ` · “${sale.reviewNote}”` : ''}
        </p>
      )}
    </Card>
  );
}
