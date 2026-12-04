import { useTranslation } from 'react-i18next';
import { Badge, Button, Card } from '../../../design-system';
import { useCurrency } from '../../../utils/currency';
import { formatDateTime } from '../../stock/stockShared';
import { personName, priceLines, resolutionKey, shortLines, soldTime } from './reviewUtils';

/** One flagged offline sale: where, when, who, what was short, and the decision. */
export default function ReviewCard({ sale, onDecide }) {
  const { t, i18n } = useTranslation();
  const { fmtCurr } = useCurrency();
  const pending = sale.reviewStatus === 'pending';
  const seller = personName(sale.createdBy);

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
        {shortLines(sale).map((l, i) => (
          <li key={`${l.itemName}-${i}`} className="text-body-sm text-fg">
            <span className="font-semibold">{l.itemName}</span>
            {': '}
            {t('salesReview.shortLine', { sold: l.quantity, had: l.had, short: l.shortQuantity })}
          </li>
        ))}
        {priceLines(sale).map((l, i) => (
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

      {pending ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onDecide(sale, 'stock_corrected')}>{t('salesReview.actions.stock_corrected')}</Button>
          <Button variant="secondary" onClick={() => onDecide(sale, 'accepted')}>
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
